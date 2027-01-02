/* Estudo de vento em 3D. WebGL2 + Web Worker, sem dependências. Eixos: x = leste, y = norte, z = cima (metros).
   GabaritoVento.montar({painel, mapa}, {dados, lote:[[x,y]..], predios:[{anel, h}], aoMudar}) -> {destruir, estado}

   MODELO (diagnóstico, não é CFD): campo inicial = perfil de potência + zonas empíricas de Röckle em cada prédio,
   depois ajustado para conservar massa (min ||u-u0||², Poisson em voxels; Sherman 1978, como no QUIC-URB).
     recirculação: Lr/H = 1,8(W/H) / [(L/H)^0,3 (1+0,24 W/H)]; u = -U(H)(1-(x/d)²); d elipsoidal   (Röckle 1990, eq. 1-3 em Singh et al., AMS)
     esteira (até 3d): u = U(z)(1-(d/x)^1,5)                                                        (idem, eq. 4)
     frente: Lf = 1,5 W/(1+0,8 W/H); u = 0,4 U(H)(z/H)^0,16                                          (Bagal et al. 2004, eq. 2 e 4)
   Hipóteses próprias: altura da zona frontal 0,6H; L/H limitado a 0,3-3; vórtice frontal, de telhado e de canal de rua omitidos;
   prédios sobrepostos: a recirculação prevalece sobre a esteira. */
(function () {
  "use strict";

  /* ================= FÍSICA (roda no Worker; precisa ser autocontida, pois vai como texto) ================= */
  function FISICA() {
    var RAD = Math.PI / 180;
    function cruzamentos(pts, t) {   // onde a linha t = const corta o polígono em (s,t): [frente, fundo] ou null
      var a = Infinity, b = -Infinity;
      for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        var p = pts[j], q = pts[i];
        if ((p[1] > t) !== (q[1] > t)) { var s = p[0] + (q[0] - p[0]) * (t - p[1]) / (q[1] - p[1]); if (s < a) a = s; if (s > b) b = s; }
      }
      return b > a ? [a, b] : null;
    }
    function dentro(x, y, a) {
      var c = false;
      for (var i = 0, j = a.length - 1; i < a.length; j = i++)
        if ((a[i][1] > y) !== (a[j][1] > y) && x < (a[j][0] - a[i][0]) * (y - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]) c = !c;
      return c;
    }
    /* cena: {cx, cy, A, dx, nz, dz, a (expoente), predios:[{anel,h,id}]}; az = rumo de onde vem o vento */
    function resolver(C, az, predios) {
      var fx = -Math.sin(az * RAD), fy = -Math.cos(az * RAD), A = C.A, h = C.dx, hz = C.dz;
      var n = Math.round(2 * A / h), nz = C.nz, nn = n * n * nz, al = C.a;
      var U = function (z) { return Math.pow(Math.max(z, 1) / 10, al); };
      var solido = new Uint8Array(nn), i, j, k, b;
      var rot = predios.map(function (p) {
        var pts = p.anel.map(function (q) { var dx = q[0] - C.cx, dy = q[1] - C.cy; return [dx * fx + dy * fy, -dx * fy + dy * fx]; });
        var s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
        pts.forEach(function (q) { s0 = Math.min(s0, q[0]); s1 = Math.max(s1, q[0]); t0 = Math.min(t0, q[1]); t1 = Math.max(t1, q[1]); });
        var H = p.h, W = Math.max(1, t1 - t0), L = Math.max(1, s1 - s0), lh = Math.min(3, Math.max(0.3, L / H));
        return { pts: pts, H: H, W: W, tc: (t0 + t1) / 2, t0: t0, t1: t1, s0: s0, id: p.id, Lr: 1.8 * W / (Math.pow(lh, 0.3) * (1 + 0.24 * W / H)), Lf: 1.5 * W / (1 + 0.8 * W / H) };
      }).sort(function (p, q) { return p.H - q.H; });
      var colunas = rot.map(function (p) { var c = []; for (var j = 0; j < n; j++) c[j] = cruzamentos(p.pts, -A + (j + 0.5) * h); return c; });
      rot.forEach(function (p, m) {
        for (j = 0; j < n; j++) {
          var t = -A + (j + 0.5) * h; if (t < p.t0 || t > p.t1) continue;
          for (i = 0; i < n; i++) {
            var s = -A + (i + 0.5) * h;
            if (!dentro(s, t, p.pts)) continue;
            for (k = 0; k < nz && (k + 0.5) * hz < p.H; k++) solido[(k * n + j) * n + i] = 1;
          }
        }
      });
      /* campo inicial nas faces u (perpendiculares ao vento); v0 = w0 = 0 */
      var u = new Float32Array((n + 1) * n * nz), v = new Float32Array(n * (n + 1) * nz), w = new Float32Array(n * n * (nz + 1));
      var Uk = []; for (k = 0; k < nz; k++) { Uk[k] = U((k + 0.5) * hz); for (j = 0; j < n; j++) for (i = 0; i <= n; i++) u[(k * n + j) * (n + 1) + i] = Uk[k]; }
      for (var passo = 0; passo < 2; passo++) rot.forEach(function (p, m) {   // 0: frente e esteira (mínimo); 1: recirculação (prevalece)
        for (j = 0; j < n; j++) {
          var c = colunas[m][j]; if (!c) continue;
          var y = (-A + (j + 0.5) * h - p.tc) / (p.W / 2), ly = 1 - y * y; if (ly <= 0) continue;
          for (k = 0; k < nz; k++) {
            var z = (k + 0.5) * hz; if (z >= p.H) break;
            var zr = z / p.H, d = p.Lr * Math.sqrt(ly * (1 - zr * zr)), zf = zr / 0.6, df = zf < 1 ? p.Lf * Math.sqrt(ly * (1 - zf * zf)) : 0;
            var i0 = Math.max(0, Math.floor((c[0] - p.Lf + A) / h)), i1 = Math.min(n, Math.ceil((c[1] + 3 * p.Lr + A) / h));
            for (i = i0; i <= i1; i++) {
              var sf = -A + i * h, at = (k * n + j) * (n + 1) + i, x = sf - c[1];
              if (passo === 0) {
                if (x > d && x < 3 * d) u[at] = Math.min(u[at], Uk[k] * (1 - Math.pow(d / x, 1.5)));
                else if (sf <= c[0] && c[0] - sf < df) u[at] = Math.min(u[at], 0.4 * U(p.H) * Math.pow(zr, 0.16));
              } else if (x >= 0 && x <= d && d > 0) u[at] = -U(p.H) * (1 - (x / d) * (x / d));
            }
          }
        }
      });
      /* conservação de massa: u = u0 - grad(phi), lap(phi) = div(u0); parede e chão sem fluxo, bordas abertas (phi = 0) */
      var phi = new Float32Array(nn), rhs = new Float32Array(nn), ch = 1 / (h * h), cz = 1 / (hz * hz), diag = new Float32Array(nn), viz = new Uint8Array(nn);
      function fechaFaces() {
        for (k = 0; k < nz; k++) for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
          var c = (k * n + j) * n + i; if (!solido[c]) continue;
          var a = (k * n + j) * (n + 1) + i; u[a] = u[a + 1] = 0;
          var bb = (k * (n + 1) + j) * n + i; v[bb] = v[bb + n] = 0;
          w[c] = w[c + n * n] = 0;
        }
        w.fill(0, 0, n * n);
      }
      fechaFaces();
      for (k = 0; k < nz; k++) for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
        var c = (k * n + j) * n + i; if (solido[c]) continue;
        var a = (k * n + j) * (n + 1) + i;
        rhs[c] = (u[a + 1] - u[a]) / h;
        var f = 0, dg = 0;   // bits: faces com vizinho fluido dentro do domínio
        if (i === 0) dg += ch; else if (!solido[c - 1]) { f |= 1; dg += ch; }
        if (i === n - 1) dg += ch; else if (!solido[c + 1]) { f |= 2; dg += ch; }
        if (j === 0) dg += ch; else if (!solido[c - n]) { f |= 4; dg += ch; }
        if (j === n - 1) dg += ch; else if (!solido[c + n]) { f |= 8; dg += ch; }
        if (k > 0 && !solido[c - n * n]) { f |= 16; dg += cz; }
        if (k === nz - 1) dg += cz; else if (!solido[c + n * n]) { f |= 32; dg += cz; }
        viz[c] = f; diag[c] = dg;
      }
      var om = 1.82, it, n2 = n * n;
      for (it = 0; it < 90; it++) {
        var maior = 0;
        for (c = 0; c < nn; c++) {
          var g = diag[c]; if (!g) continue;
          var m_ = viz[c], som = -rhs[c];
          if (m_ & 1) som += ch * phi[c - 1];
          if (m_ & 2) som += ch * phi[c + 1];
          if (m_ & 4) som += ch * phi[c - n];
          if (m_ & 8) som += ch * phi[c + n];
          if (m_ & 16) som += cz * phi[c - n2];
          if (m_ & 32) som += cz * phi[c + n2];
          var dlt = om * (som / g - phi[c]); phi[c] += dlt; if (dlt > maior) maior = dlt; else if (-dlt > maior) maior = -dlt;
        }
        if (it > 30 && maior < 0.004) break;
      }
      for (k = 0; k < nz; k++) for (j = 0; j < n; j++) for (i = 0; i <= n; i++) {
        a = (k * n + j) * (n + 1) + i; c = (k * n + j) * n + i;
        u[a] -= ((i < n ? phi[c] : 0) - (i > 0 ? phi[c - 1] : 0)) / h;
      }
      for (k = 0; k < nz; k++) for (j = 0; j <= n; j++) for (i = 0; i < n; i++) {
        var av = (k * (n + 1) + j) * n + i; c = (k * n + j) * n + i;
        v[av] -= ((j < n ? phi[c] : 0) - (j > 0 ? phi[c - n] : 0)) / h;
      }
      for (k = 1; k <= nz; k++) for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
        c = (k * n + j) * n + i;
        w[c] -= ((k < nz ? phi[c] : 0) - phi[c - n2]) / hz;
      }
      fechaFaces();
      var cu = new Float32Array(nn), cv = new Float32Array(nn), cw = new Float32Array(nn);
      for (k = 0; k < nz; k++) for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
        c = (k * n + j) * n + i; if (solido[c]) continue;
        a = (k * n + j) * (n + 1) + i; av = (k * (n + 1) + j) * n + i;
        cu[c] = (u[a] + u[a + 1]) / 2; cv[c] = (v[av] + v[av + n]) / 2; cw[c] = (w[c] + w[c + n2]) / 2;
      }
      return { n: n, nz: nz, h: h, hz: hz, A: A, fx: fx, fy: fy, u: cu, v: cv, w: cw, solido: solido, rot: rot, colunas: colunas, U: U };
    }
    function amostra(F, s, t, z, o) {   // interpolação trilinear; false = fora do domínio ou dentro de prédio
      var x = (s + F.A) / F.h - 0.5, y = (t + F.A) / F.h - 0.5, q = z / F.hz - 0.5, n = F.n;
      if (x < 0 || y < 0 || x >= n - 1 || y >= n - 1 || q >= F.nz - 1) return false;
      if (q < 0) q = 0;
      var i = x | 0, j = y | 0, k = q | 0, a = x - i, b = y - j, c = q - k;
      var su = 0, sv = 0, sw = 0, peso = 0;
      for (var m = 0; m < 8; m++) {
        var di = m & 1, dj = (m >> 1) & 1, dk = m >> 2, id = ((k + dk) * n + j + dj) * n + i + di;
        var p = (di ? a : 1 - a) * (dj ? b : 1 - b) * (dk ? c : 1 - c);
        if (F.solido[id]) continue;
        su += p * F.u[id]; sv += p * F.v[id]; sw += p * F.w[id]; peso += p;
      }
      if (peso < 0.5) return false;
      o[0] = su / peso; o[1] = sv / peso; o[2] = sw / peso; return true;
    }
    /* amostras de fachada: velocidade horizontal a até 4 m da parede / U(z); e qual prédio cobre o ponto */
    function fachada(C, F, pontos) {
      var r = new Float32Array(pontos.length), quem = new Int16Array(pontos.length), o = [0, 0, 0];
      pontos.forEach(function (p, m) {
        var achou = false, s, t, dists = [4, 2.5, 1.5];
        for (var d = 0; d < 3 && !achou; d++) {
          var dx = p[0] + p[3] * dists[d] - C.cx, dy = p[1] + p[4] * dists[d] - C.cy;
          s = dx * F.fx + dy * F.fy; t = -dx * F.fy + dy * F.fx;
          achou = amostra(F, s, t, p[2], o);
        }
        r[m] = achou ? Math.hypot(o[0], o[1]) / F.U(p[2]) : 0;   // conta o ar em movimento, inclusive o retorno da recirculação
        quem[m] = -1;
        var j = Math.floor((t + F.A) / F.h), maior = 0;
        if (j < 0 || j >= F.n) return;
        F.rot.forEach(function (b, q) {
          if (b.id < 0 || p[2] >= b.H) return;
          var c = F.colunas[q][j]; if (!c) return;
          var y = (t - b.tc) / (b.W / 2), ly = 1 - y * y; if (ly <= 0) return;
          var zr = p[2] / b.H, d_ = b.Lr * Math.sqrt(ly * (1 - zr * zr)), x = s - c[1], f = 0;
          if (x > 0 && x < 3 * d_) f = x <= d_ ? 1 : Math.pow(d_ / x, 1.5);
          else if (s < c[0] && c[0] - s < b.Lf && zr < 0.6) f = 0.6;
          if (f > maior) { maior = f; quem[m] = b.id; }
        });
      });
      return { r: r, quem: quem };
    }
    /* linhas de corrente: [x, y, z, velocidade relativa, sentido ao longo do vento, tempo] por ponto */
    function linhas(C, F, alturas, passoT) {
      var out = [], ini = [0], o = [0, 0, 0], o2 = [0, 0, 0], A = F.A, total = 0;
      function solta(s, t, z) {
        var tau = 0, q = 0;
        for (var p = 0; p < 190; p++) {
          if (!amostra(F, s, t, z, o)) break;
          var m = Math.hypot(o[0], o[1], o[2]); if (m < 0.03) break;
          var d = 1.8 / m;
          out.push(C.cx + s * F.fx - t * F.fy, C.cy + s * F.fy + t * F.fx, z, m / F.U(z), o[0] / m, tau); q++;
          if (!amostra(F, s + o[0] * d / 2, t + o[1] * d / 2, Math.max(0.5, z + o[2] * d / 2), o2)) break;
          var m2 = Math.hypot(o2[0], o2[1], o2[2]) || 1;
          s += o2[0] * 1.8 / m2; t += o2[1] * 1.8 / m2; z = Math.max(0.5, z + o2[2] * 1.8 / m2); tau += 1.8 / Math.max(0.15, m2);
        }
        if (q > 4) { total += q; ini.push(total); } else out.length = total * 6;
      }
      var lim = A * 0.74;
      alturas.forEach(function (z, k) { for (var t = -lim + (k * passoT) / alturas.length; t <= lim; t += passoT) solta(-A * 0.82, t, z); });
      return { p: new Float32Array(out), ini: new Int32Array(ini) };
    }
    function trabalhar(msg, responder) {
      if (msg.tipo === "cena") { trabalhar.C = msg.cena; return; }
      var C = trabalhar.C;
      if (msg.tipo === "rumo") {   // fachadas com e sem os vizinhos
        var F = resolver(C, msg.az, C.predios), com = fachada(C, F, C.pontos);
        var G = resolver(C, msg.az, C.predios.filter(function (p) { return p.id < 0; })), sem = fachada(C, G, C.pontos);
        responder({ tipo: "rumo", ver: msg.ver, i: msg.i, com: com.r, sem: sem.r, quem: com.quem });
      } else if (msg.tipo === "vista") {
        var V = resolver(C, msg.az, C.predios), L = linhas(C, V, msg.alturas, msg.passo);
        var k = Math.max(0, Math.min(V.nz - 1, Math.round(msg.z / V.hz - 0.5))), corte = new Float32Array(V.n * V.n);
        for (var c = 0; c < V.n * V.n; c++) { var id = k * V.n * V.n + c; corte[c] = V.solido[id] ? -1 : Math.hypot(V.u[id], V.v[id]) / V.U((k + 0.5) * V.hz); }
        responder({ tipo: "vista", ver: msg.ver, az: msg.az, linhas: L.p, ini: L.ini, corte: corte, n: V.n, A: V.A, fx: V.fx, fy: V.fy, z: msg.z });
      }
    }
    return { resolver: resolver, amostra: amostra, fachada: fachada, linhas: linhas, trabalhar: trabalhar, dentro: dentro };
  }
  var fisica = FISICA();
  if (typeof module !== "undefined" && module.exports) { module.exports = fisica; return; }

  function criarMotor(receber) {
    var w = null, fila = [], timer = 0, morto = false;
    try {
      var url = URL.createObjectURL(new Blob(["var F=(" + FISICA.toString() + ")();onmessage=function(e){F.trabalhar(e.data,function(r){postMessage(r)})}"], { type: "text/javascript" }));
      w = new Worker(url);
      w.onmessage = function (e) { receber(e.data); };
    } catch (e) { w = null; }
    var local = FISICA();   // reserva: sem Worker (CSP), roda no fio principal, um rumo por vez
    function toca() { timer = 0; if (morto || !fila.length) return; local.trabalhar(fila.shift(), receber); timer = setTimeout(toca, 16); }
    return {
      worker: !!w,
      pedir: function (m) { if (w) w.postMessage(m); else { fila.push(m); if (!timer) timer = setTimeout(toca, 16); } },
      fim: function () { morto = true; clearTimeout(timer); if (w) w.terminate(); }
    };
  }

  /* ================= DADOS DE VENTO (mesmos recortes da versão B) ================= */
  var RAD = Math.PI / 180, NO = 0.514444;
  var R16 = "N NNE NE ENE L ESE SE SSE S SSO SO OSO O ONO NO NNO".split(" ");
  var NOME = ["norte", "nordeste", "leste", "sudeste", "sul", "sudoeste", "oeste", "noroeste"];
  var ESTS = ["Ano", "Verão", "Outono", "Inverno", "Prim."];
  var QUANDO = [["Dia todo", [0, 1, 2, 3]], ["0–6h", [0]], ["6–12h", [1]], ["12–18h", [2]], ["18–24h", [3]], ["Calor ≥26°", [4]], ["Frio ≤18°", [5]], ["Chuva", [6]]];
  var TERRENO = [[0.4319, 0.22], [0.2097, 0.33]];   // K, a da lei de potência (tabela do IESVE): bairro, centro denso
  function soma(d, est, q) {
    var o = [], s, k, i;
    for (i = 0; i < 35; i++) o[i] = 0;
    for (s = 0; s < 4; s++) if (!est || s === est - 1) for (k = 0; k < QUANDO[q][1].length; k++) {
      var c = d.cubo[s][QUANDO[q][1][k]];
      for (i = 0; i < 35; i++) o[i] += c[i];
    }
    var n = o[0] || 1, p = [], v = [];
    for (i = 0; i < 16; i++) { p[i] = o[3 + i] / n; v[i] = o[3 + i] ? o[19 + i] / o[3 + i] * NO : 0; }
    return { n: o[0], calma: o[1] / n, p: p, v: v };
  }

  /* ================= GEOMETRIA ================= */
  function area2(a) { var s = 0; for (var i = 0; i < a.length; i++) { var p = a[i], q = a[(i + 1) % a.length]; s += p[0] * q[1] - q[0] * p[1]; } return s; }
  function limpar(a) {
    var o = a.filter(function (p, i) { var q = a[(i + 1) % a.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.3; });
    if (area2(o) < 0) o.reverse();
    return o;
  }
  function recuar(a, d) {   // recuo igual em todos os lados (anti-horário)
    for (; d > 0.2; d *= 0.7) {
      var L = a.map(function (p, i) { var q = a[(i + 1) % a.length], dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy); return { p: [p[0] - dy / c * d, p[1] + dx / c * d], d: [dx / c, dy / c] }; });
      var o = a.map(function (v, i) {
        var l = L[(i + a.length - 1) % a.length], m = L[i], den = l.d[0] * m.d[1] - l.d[1] * m.d[0];
        if (Math.abs(den) < 0.05) return m.p;
        var t = ((m.p[0] - l.p[0]) * m.d[1] - (m.p[1] - l.p[1]) * m.d[0]) / den, x = [l.p[0] + l.d[0] * t, l.p[1] + l.d[1] * t];
        return Math.hypot(x[0] - v[0], x[1] - v[1]) > 4 * d ? m.p : x;
      });
      var valido = area2(o) > 0.2 * area2(a) && o.every(function (p, i) { var q = o[(i + 1) % o.length]; return (q[0] - p[0]) * L[i].d[0] + (q[1] - p[1]) * L[i].d[1] > -0.01; });
      if (valido) return o;
    }
    return a.slice();
  }
  function triangular(a) {   // orelhas
    var idx = a.map(function (_, i) { return i; }), t = [], guarda = 0;
    function cruz(o, p, q) { return (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]); }
    while (idx.length > 3 && guarda++ < 2000) {
      var cortou = false;
      for (var i = 0; i < idx.length; i++) {
        var x = idx[(i + idx.length - 1) % idx.length], y = idx[i], z = idx[(i + 1) % idx.length];
        if (cruz(a[x], a[y], a[z]) <= 0) continue;
        if (idx.some(function (k) { return k !== x && k !== y && k !== z && cruz(a[x], a[y], a[k]) >= 0 && cruz(a[y], a[z], a[k]) >= 0 && cruz(a[z], a[x], a[k]) >= 0; })) continue;
        t.push([x, y, z]); idx.splice(i, 1); cortou = true; break;
      }
      if (!cortou) break;
    }
    if (idx.length === 3) t.push(idx.slice());
    return t;
  }

  /* ================= WEBGL ================= */
  var VS = "#version 300 es\nlayout(location=0) in vec3 p; layout(location=1) in vec3 c; uniform mat4 cam; out vec3 vp, vc; void main(){ vp=p; vc=c; gl_Position=cam*vec4(p,1.); }";
  var FS = "#version 300 es\nprecision highp float; in vec3 vp, vc; uniform float chapado, alfa; out vec4 o; void main(){ vec3 c=vc; if(chapado<.5){ vec3 n=normalize(cross(dFdx(vp),dFdy(vp))); float l=max(0.,dot(n,normalize(vec3(-.45,-.6,.66)))); c=vc*(.66+.36*l)*mix(.86,1.,smoothstep(0.,9.,vp.z)+step(.95,abs(n.z))); } o=vec4(min(c,vec3(1.))*alfa,alfa); }";
  var VSF = "#version 300 es\nlayout(location=0) in vec3 p; layout(location=1) in vec3 q; layout(location=2) in vec4 d; uniform mat4 cam; uniform vec2 tela; uniform float larg; out vec4 vd; out float lado;\n" +
    "void main(){ vec4 a=cam*vec4(p,1.), b=cam*vec4(q,1.); vec2 t=(b.xy-a.xy)*tela; float n=length(t); t = n>1e-5 ? t/n : vec2(1,0); lado=d.x; vd=d; float w=larg*(.55+.45*clamp(d.y,0.,1.4)); a.xy += vec2(-t.y,t.x)*d.x*w/tela; gl_Position=a; }";
  var FSF = "#version 300 es\nprecision highp float; in vec4 vd; in float lado; uniform float hora, forca; uniform vec3 lento, rapido, volta; out vec4 o;\n" +
    "void main(){ float f=fract(vd.w/34.-hora+vd.z*0.+0.); float cauda=pow(f,3.)*(1.-smoothstep(.965,1.,f)); float borda=1.-smoothstep(.45,1.,abs(lado));\n" +
    " vec3 c=mix(lento,rapido,smoothstep(.3,1.15,vd.y)); if(vd.z<0.) c=volta; float a=(.10+.90*cauda)*borda*forca; o=vec4(c*a,a); }";
  var VST = "#version 300 es\nlayout(location=0) in vec3 p; layout(location=1) in vec2 t; uniform mat4 cam; out vec2 vt; void main(){ vt=t; gl_Position=cam*vec4(p,1.); }";
  var FST = "#version 300 es\nprecision highp float; in vec2 vt; uniform sampler2D tex; uniform float forca; out vec4 o; void main(){ vec4 c=texture(tex,vt); float b=smoothstep(.0,.16,min(min(vt.x,1.-vt.x),min(vt.y,1.-vt.y))); o=c*forca*b; }";

  function programa(gl, v, f) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(function (s) { var sh = gl.createShader(s[0]); gl.shaderSource(sh, s[1]); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); });
    gl.linkProgram(p);
    var u = {}; for (var i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { var nome = gl.getActiveUniform(p, i).name; u[nome] = gl.getUniformLocation(p, nome); }
    return { p: p, u: u };
  }
  function malha(gl, dados, tam) {   // tam: componentes por atributo
    var vao = gl.createVertexArray(), b = gl.createBuffer(), passo = tam.reduce(function (s, x) { return s + x; }, 0), off = 0;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dados), gl.STATIC_DRAW);
    tam.forEach(function (t, i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, t, gl.FLOAT, false, passo * 4, off * 4); off += t; });
    gl.bindVertexArray(null);
    return { a: vao, b: b, n: dados.length / passo };
  }
  function solta(gl, m) { if (m) { gl.deleteBuffer(m.b); gl.deleteVertexArray(m.a); } }
  function paralela(alvo, dir, meiaL, meiaA, fundo) {   // a mesma projeção do estudo de sol
    var z = dir, up = Math.abs(z[2]) > 0.999 ? [0, 1, 0] : [0, 0, 1];
    var x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]], n = Math.hypot(x[0], x[1], x[2]);
    x = [x[0] / n, x[1] / n, x[2] / n];
    var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    function p(a) { return a[0] * alvo[0] + a[1] * alvo[1] + a[2] * alvo[2]; }
    var v = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -p(x), -p(y), -p(z), 1], s = [1 / meiaL, 1 / meiaA, -1 / fundo, 1];
    return new Float32Array(v.map(function (q, i) { return q * s[i % 4]; }));
  }
  function hex(h) { h = h.trim().replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16) / 255; }); }
  function mistura(a, b, k) { return [0, 1, 2].map(function (i) { return a[i] + (b[i] - a[i]) * k; }); }
  var RAMPA = ["#C2654A", "#E8C9A8", "#E9E2D0", "#8FB0C8", "#2C5F8E"].map(hex);
  function rampa(f) { var x = Math.max(0, Math.min(0.9999, f)) * 4, i = x | 0; return mistura(RAMPA[i], RAMPA[i + 1], x - i); }
  var ESCALA = 0.6;   // fachada: azul cheio = vento chega em 60% das horas

  /* ================= INTERFACE ================= */
  var pc = function (x) { return Math.round(x * 100) + "%"; };
  var ms = function (x) { return x.toFixed(1).replace(".", ",") + " m/s"; };
  var andar = function (a) { return a ? a + "º andar" : "térreo"; };
  function seg(nome, itens, sel) { return '<div class="vt-seg est-seg" data-g="' + nome + '">' + itens.map(function (t, i) { return '<button type="button" data-v="' + i + '" aria-pressed="' + (i === sel) + '">' + t + "</button>"; }).join("") + "</div>"; }
  function faixaH(k, rot, min, max, val, passo) { return '<label class="vt-faixa est-faixa"><span>' + rot + ' <b data-o="' + k + '"></b></span><input type="range" data-r="' + k + '" min="' + min + '" max="' + max + '" step="' + (passo || 1) + '" value="' + val + '"></label>'; }
  function setor(r, i) {
    var a = (i * 22.5 - 10) * RAD, b = (i * 22.5 + 10) * RAD, f = function (x) { return x.toFixed(1); };
    return "M60 60L" + f(60 + r * Math.sin(a)) + " " + f(60 - r * Math.cos(a)) + "A" + f(r) + " " + f(r) + " 0 0 1 " + f(60 + r * Math.sin(b)) + " " + f(60 - r * Math.cos(b)) + "Z";
  }

  function montar(alvo, o) {
    var d = o.dados, lote = limpar(o.lote), P = alvo.painel, M = alvo.mapa, morto = false;
    var cx = 0, cy = 0; lote.forEach(function (p) { cx += p[0] / lote.length; cy += p[1] / lote.length; });
    var raioLote = 0; lote.forEach(function (p) { raioLote = Math.max(raioLote, Math.hypot(p[0] - cx, p[1] - cy)); });
    var R = Math.min(115, Math.max(72, raioLote * 4));
    var viz = (o.predios || []).map(function (b) {
      var a = limpar(b.anel), x = 0, y = 0; a.forEach(function (p) { x += p[0] / a.length; y += p[1] / a.length; });
      return { anel: a, h: Math.max(3, b.h), cx: x, cy: y };
    });
    /* 28/12: o entorno até a mesma distância do Sol e da Viabilidade, para os três terem a mesma cara. Só os de perto entram na
       conta do ar (viz); os de mais longe (alem) são desenho, sem efeito no vento */
    var todos = viz.filter(function (b) { return b.anel.length > 2; });
    viz = todos.filter(function (b) { return Math.hypot(b.cx - cx, b.cy - cy) < R * 1.25; });
    var alem = todos.filter(function (b) { var dd = Math.hypot(b.cx - cx, b.cy - cy); return dd >= R * 1.25 && dd < 320; });
    viz.forEach(function (b, i) { b.id = i; });
    var e = { est: 0, q: 0, andar: 1, pisos: 6, recuo: 3, ter: 0, dir: null, sel: null, corte: null };
    /* a câmera dos três estudos (v2.js): mesma altura e o lote do mesmo tamanho na tela; o rumo continua o de onde chega o vento */
    var CAM = window.GabaritoEstudoCamera;
    var zoom0 = CAM ? Math.max(0.5, Math.min(6, R * 0.68 / CAM.meia(raioLote))) : 1.12;
    var cam = { az: 305, el: CAM ? CAM.el : 47, zoom: zoom0 }, camAlvo = null, pan = [0, 0];
    var obra, fach, H, ver = 0, rumos = [], feitos = 0, vista = null, vistaPedida = "", vistas_ = {}, pedidas = {}, mistura = [], rosa, res, culpado = -1;

    P.classList.add("vt-painel"); M.classList.add("vt-mapa");
    function campo(t, corpo) { return "<fieldset><legend>" + t + "</legend>" + corpo + "</fieldset>"; }
    P.innerHTML =
      /* o mesmo cabeçalho e o mesmo fim (aviso + fontes) da Viabilidade e do Sol (v2.css, "os três estudos com a mesma montagem") */
      '<header class="fsec-cab est-cab"><h3>Vento</h3><span class="fonte mono">Pampulha · ' + d.periodo + "</span></header>" +
      '<div class="vt-numeros" data-o="rosa"></div><p class="vt-resposta" data-o="janelas" aria-live="polite"></p>' +
      '<div class="est-duas"><div>' +
      campo("Quando", seg("est", ESTS, 0) + '<select class="vt-sel" data-q aria-label="Recorte do dia ou do tempo">' + QUANDO.map(function (q, i) { return '<option value="' + i + '">' + q[0] + "</option>"; }).join("") + "</select>") +
      campo("Seu prédio", faixaH("pisos", "Andares", 1, 20, 6) + faixaH("recuo", "Recuo", 0, 6, 3, 0.5) + faixaH("andar", "Janela no", 0, 5, 1)) +
      '</div><div>' +
      campo("De onde vem", '<div class="vt-rosa"><svg viewBox="0 0 120 120" role="img" aria-label="Rosa dos ventos; toque num rumo para ver no modelo"></svg></div>') +
      campo("Vento em cada fachada", '<div data-o="fach"></div>') +
      '</div></div>' +
      '<div class="est-duas"><div>' + campo("Vizinhos", '<p data-o="viz"></p>') + '</div><div>' +
      campo("Ao longo do dia", '<div data-o="horas"></div><p data-o="quando"></p>') + '</div></div>' +
      '<details><summary>O que a norma pede</summary><ul>' +
      "<li><b>NBR 15220-3 (2005)</b>: BH na zona 3; aberturas de 15% a 25% do piso e ventilação cruzada no verão. <i>Lido no projeto de 2003 (LabEEE), não no texto final.</i></li>" +
      "<li><b>NBR 15220-3 (2024)</b>: BH na zona 3B. <i>Fonte secundária.</i></li>" +
      "<li><b>Código de Edificações de BH</b> (Lei 9.725/09, Anexo III pela Lei 11.834/25), multifamiliar: vão de 1/6 do piso em estar e dormitório (1/5 por varanda). <i>Lido no LegisWeb.</i></li>" +
      "<li><b>NBR 15575-4</b>: 7% do piso só onde não há lei local. <i>Fonte secundária.</i></li></ul></details>" +
      '<details><summary>Método e limites</summary><p class="vt-ter-tit">Rugosidade do entorno</p>' + seg("ter", ["Bairro", "Centro denso"], 0) +
      "<p>Modelo diagnóstico na linha do QUIC-URB: perfil em lei de potência, zonas de Röckle (1990) atrás de cada prédio, zona frontal de Bagal et al. (2004) e conservação de massa em blocos de cerca de 3 m (Sherman 1978). <b>Não é CFD e não foi comparado com túnel de vento nem medição.</b></p>" +
      "<p>Hipóteses nossas: altura da zona frontal; sem vórtice de telhado, rua ou esquina; sem relevo e árvores; só prédios até " + Math.round(R * 1.25) + " m entram na conta (os de mais longe aparecem só como referência). O volume no lote é de ensaio, não o permitido pela lei.</p>" +
      "<p>A porcentagem da fachada são as horas com vento a até 60° de frente, descontado quanto os vizinhos reduzem a velocidade do ar a 4 m dela. O ar que volta na recirculação conta como movimento, então perto de um prédio a porcentagem pode ser otimista.</p>" +
      '<p data-o="confins"></p></details>' +
      '<p class="est-aviso">Ilustração para estudo preliminar: não é CFD e não foi comparada com túnel de vento nem medição.</p>' +
      '<details class="fsec-fontes"><summary><span class="fsec-fontes-btn">De onde vêm estes dados?</span></summary><div class="fontes-corpo"><ul>' +
      "<li><b>Vento</b>: " + d.fonte + ". Estação " + d.estacao + ", " + d.periodo + ", " + d.horas.toLocaleString("pt-BR") + " horas (" + pc(d.cobertura) + " do período), UTC-3.</li>" +
      "<li><b>Prédios</b>: contornos e alturas aproximados do entorno, os mesmos do estudo de sol.</li></ul></div></details>";
    M.innerHTML = '<canvas tabindex="0" aria-label="Modelo 3D do vento entre os prédios. Arraste para girar."></canvas><div class="vt-rot" data-o="rotulos" aria-hidden="true"></div>' +
      '<p class="vt-selo est-selo"><b data-o="leg"></b><span>Simulação simplificada, não é CFD</span><span data-o="ampl" hidden>Diferença entre épocas ampliada no desenho</span><span data-o="prog" role="status"></span></p>' +
      '<div class="vt-bts sol-mapa-bts est-bts"><button type="button" data-norte aria-label="Norte para cima" title="Norte para cima"><svg viewBox="-10 -10 20 20" aria-hidden="true"><g data-o="agulha"><path d="M0 -8L4 1H-4Z" fill="#B0402C"/><path d="M0 8L4 1H-4Z" fill="currentColor" opacity=".45"/></g></svg></button><button type="button" data-zoom="1.3" aria-label="Aproximar">+</button><button type="button" data-zoom="0.77" aria-label="Afastar">−</button></div>' +
      '<div class="vt-pe est-pe"><div class="vt-escala"><span>pouco vento</span><i></i><span>muito</span></div><div class="vt-vistas"><button type="button" data-vista="iso" aria-pressed="true">Perspectiva</button><button type="button" data-vista="topo" aria-pressed="false">De cima</button><button type="button" data-corte aria-pressed="false" title="Mostra a velocidade num corte horizontal na altura da janela">Corte</button></div></div>';
    var $ = function (k) { return P.querySelector('[data-o="' + k + '"]') || M.querySelector('[data-o="' + k + '"]'); };
    var svg = P.querySelector(".vt-rosa svg"), tela = M.querySelector("canvas");
    var gl = tela.getContext("webgl2", { antialias: true });
    if (!gl) { M.innerHTML = '<p class="vt-selo">Este navegador não abre o modelo 3D. As respostas ao lado continuam valendo.</p>'; }

    var S = null, G = {}, tex = null, claro = true, COR = {};
    if (gl) { S = { m: programa(gl, VS, FS), f: programa(gl, VSF, FSF), t: programa(gl, VST, FST) }; tex = gl.createTexture(); }

    function tema() {
      var cs = getComputedStyle(M), v = function (n, alt) { var x = cs.getPropertyValue(n).trim(); return x.charAt(0) === "#" ? hex(x) : hex(alt); };
      var papel = v("--papel", "#F2EDE0"); claro = papel[0] + papel[1] + papel[2] > 1.5;
      COR = claro ? { fundo: papel, chao: [0.87, 0.84, 0.78], viz: [0.83, 0.81, 0.77], culpa: [0.80, 0.74, 0.65], aresta: [0.55, 0.52, 0.46], lote: [0.89, 0.66, 0.56], terra: hex("#B0402C"), lento: hex("#9AA6AE"), rapido: hex("#1F4E7A"), volta: hex("#B0402C") }
        : { fundo: papel, chao: [0.20, 0.20, 0.195], viz: [0.40, 0.39, 0.36], culpa: [0.52, 0.47, 0.40], aresta: [0.56, 0.54, 0.50], lote: [0.36, 0.22, 0.18], terra: hex("#E08A70"), lento: hex("#6F7E89"), rapido: hex("#BFE0FF"), volta: hex("#F09A7E") };
    }

    /* ---- volume no lote, fachadas e amostras ---- */
    function montarObra() {
      obra = recuar(lote, e.recuo); H = e.pisos * 3;
      var g = {}, pontos = [], i;
      for (i = 0; i < obra.length; i++) {
        var a = obra[i], b = obra[(i + 1) % obra.length], dx = b[0] - a[0], dy = b[1] - a[1], c = Math.hypot(dx, dy);
        if (c < 0.5) continue;
        var nx = dy / c, ny = -dx / c, k = Math.round(((Math.atan2(nx, ny) / RAD + 360) % 360) / 45) % 8;
        var f = g[k] || (g[k] = { k: k, rumo: R16[k * 2], c: 0, sx: 0, sy: 0, arestas: [] });
        f.c += c; f.sx += nx * c; f.sy += ny * c; f.arestas.push({ a: a, b: b, c: c, nx: nx, ny: ny });
      }
      fach = Object.keys(g).map(function (k) { return g[k]; }).filter(function (f) { return f.c >= 2.5; });
      fach.forEach(function (f) {
        f.az = (Math.atan2(f.sx, f.sy) / RAD + 360) % 360; f.ini = pontos.length;
        f.mx = 0; f.my = 0; f.arestas.forEach(function (q) { f.mx += (q.a[0] + q.b[0]) / 2 * q.c / f.c; f.my += (q.a[1] + q.b[1]) / 2 * q.c / f.c; });
        for (var p = 0; p < e.pisos; p++) [0.17, 0.5, 0.83].forEach(function (t) {
          var x = t * f.c, m = 0; while (m < f.arestas.length - 1 && x > f.arestas[m].c) x -= f.arestas[m++].c;
          var q = f.arestas[m], u = x / q.c;
          pontos.push([q.a[0] + (q.b[0] - q.a[0]) * u, q.a[1] + (q.b[1] - q.a[1]) * u, 1.5 + 3 * p, q.nx, q.ny]);
        });
      });
      return pontos;
    }
    function novaCena() {
      ver++; fila16 = [];
      var pontos = montarObra(), hmax = H; viz.forEach(function (b) { hmax = Math.max(hmax, b.h); });
      var topo = Math.min(130, Math.max(45, hmax * 1.6)), nz = Math.min(24, Math.ceil(topo / 3));
      var A = R * 1.12, dx = Math.max(3, 2 * A / (M.clientWidth < 500 ? 56 : 72));   // celular: blocos um pouco maiores A = Math.round(2 * A / dx) * dx / 2;
      cenaAtual = { cx: cx, cy: cy, A: A, dx: dx, nz: nz, dz: topo / nz, a: TERRENO[e.ter][1], pontos: pontos, predios: viz.map(function (b) { return { anel: b.anel, h: b.h, id: b.id }; }).concat([{ anel: obra, h: H, id: -1 }]) };
      motorV.pedir({ tipo: "cena", cena: cenaAtual });
      rumos = []; feitos = 0; vista = null; vistaPedida = ""; vistas_ = {}; pedidas = {}; G.corteN = 0;
      atualizar(true);
      var ordem = rosa.p.map(function (_, i) { return i; }).sort(function (a, b) { return rosa.p[b] - rosa.p[a]; });
      emEspera = function () { emEspera = null; fila16 = ordem.map(function (i) { return { tipo: "rumo", ver: ver, i: i, az: i * 22.5 }; }); ligarFrota(); };   // só depois que o desenho aparece
      if (!gl) emEspera();
    }
    var emEspera = null, t0 = performance.now(), medida = { primeiro: 0, tudo: 0 };
    function receber(r) {
      if (morto || r.ver !== ver) return;
      if (r.tipo === "rumo") {
        rumos[r.i] = r; feitos++;
        if (feitos === 16) { medida.tudo = Math.round(performance.now() - t0); atualizar(); }
        else if (feitos === 3 || feitos === 8) atualizar();
        else progresso();
      } else {
        if (!medida.primeiro) medida.primeiro = Math.round(performance.now() - t0);
        vistas_[r.az / 22.5 + "|" + r.z] = r; compor();
        if (emEspera && vista) emEspera();
      }
    }
    /* os workers são criados uma vez; cada um recebe um rumo por vez, então trocar o prédio só esvazia a fila daqui */
    var QTOS = Math.max(1, Math.min(M.clientWidth < 500 ? 2 : 4, (navigator.hardwareConcurrency || 2) - 1));
    var motorV = criarMotor(receber), motores = [], fila16 = [], cenaAtual = null;
    function proximo(i) { var j = fila16.shift(); motores[i].livre = !j; if (j) motores[i].pedir(j); }
    function ligarFrota() {
      while (motores.length < (motorV.worker ? QTOS : 1)) (function (i) {
        motores[i] = criarMotor(function (r) { receber(r); if (!morto) proximo(i); });
        motores[i].livre = true;
      })(motores.length);
      motores.forEach(function (m, i) { if (m.ver !== ver) { m.ver = ver; m.pedir({ tipo: "cena", cena: cenaAtual }); } if (m.livre) proximo(i); });
    }
    function progresso() { $("prog").textContent = feitos < 16 ? "Calculando os 16 rumos: " + feitos : ""; }

    /* ---- respostas ---- */
    function avaliar(f, p) {   // no andar p, sobre os rumos já calculados
      var bate = 0, chega = 0, sai = 0, vel = 0, culpa = {};
      for (var i = 0; i < 16; i++) {
        var rm = rumos[i], c = Math.cos((i * 22.5 - f.az) * RAD), peso = rosa.p[i];
        if (!rm || !peso) continue;
        if (c <= -0.5) sai += peso;
        if (c < 0.5) continue;
        var t = 0;
        for (var j = 0; j < 3; j++) {
          var k = f.ini + p * 3 + j, v = rm.sem[k] > 0.02 ? Math.min(1, rm.com[k] / rm.sem[k]) : 1;
          t += v / 3;
          if (rm.quem[k] >= 0 && v < 0.95) culpa[rm.quem[k]] = (culpa[rm.quem[k]] || 0) + (1 - v) * peso;
        }
        bate += peso; chega += peso * t; vel += peso * t * rosa.v[i];
      }
      var pior = Object.keys(culpa).sort(function (a, b) { return culpa[b] - culpa[a]; })[0];
      return { bate: bate, chega: chega, sai: sai, v: chega ? vel / chega : 0, culpado: pior == null ? -1 : +pior };
    }
    function dirAtual() { if (e.dir != null) return e.dir; var m = 0; rosa.p.forEach(function (p, i) { if (p > rosa.p[m]) m = i; }); return m; }
    /* a animação segue o recorte escolhido: sem um rumo tocado, entram os rumos que mais ventam NAQUELA época, cada um com
       tantas linhas quanto a parte das horas em que venta dali (e mais depressa onde a velocidade medida é maior) */
    function ampliar(a, b) { return b ? Math.pow(a / b, 3) : 1; }
    function mediaV(r) { var vm = 0, pt = 0; r.p.forEach(function (p, i) { vm += p * r.v[i]; pt += p; }); return pt ? vm / pt : 0; }
    function misturaAtual() {
      if (e.dir != null) return [{ i: e.dir, q: 1, s: 1 }];
      var ord = rosa.p.map(function (_, i) { return i; }).sort(function (a, b) { return rosa.p[b] - rosa.p[a]; });
      var vm = 0, pt = 0; rosa.p.forEach(function (p, i) { vm += p * rosa.v[i]; pt += p; }); vm = pt ? vm / pt : 1;
      /* as épocas em BH são parecidas (leste domina o ano todo): no desenho a diferença de cada uma para o ano é ampliada
         (ao cubo), só na quantidade de linhas e no ritmo; os números ao lado são os medidos */
      var ano = e.est ? soma(d, 0, e.q) : rosa;
      return ord.slice(0, 4).filter(function (i, n) { return !n || rosa.p[i] >= 0.035; })
        .map(function (i) { return { i: i, q: Math.max(0.05, Math.min(1, rosa.p[i] * 1.6 * ampliar(rosa.p[i], ano.p[i]))), s: vm ? Math.max(0.6, Math.min(1.6, rosa.v[i] / vm)) || 1 : 1 }; });
    }
    function pedirVista() {
      if (!gl) return;
      var z = 1.5 + 3 * e.andar;
      mistura = misturaAtual();
      mistura.forEach(function (m) {
        var k = m.i + "|" + z, kp = ver + "|" + k;
        if (vistas_[k] || pedidas[kp]) return;
        pedidas[kp] = 1;
        motorV.pedir({ tipo: "vista", ver: ver, az: m.i * 22.5, z: z, passo: M.clientWidth < 500 ? 8 : 6, alturas: [z, Math.max(z + 5, H * 0.55)] });
      });
      compor();
    }
    function compor() {
      var z = 1.5 + 3 * e.andar;
      if (!mistura.length || !vistas_[mistura[0].i + "|" + z]) return;   // o rumo principal primeiro
      var partes = mistura.filter(function (m) { return vistas_[m.i + "|" + z]; });
      var chave = ver + "|" + z + "|" + partes.map(function (m) { return [m.i, Math.round(m.q * 40), Math.round(m.s * 20)].join(":"); }).join();
      if (chave === vistaPedida) return;
      vistaPedida = chave;
      vista = { base: vistas_[mistura[0].i + "|" + z], partes: partes.map(function (m) { return { v: vistas_[m.i + "|" + z], q: m.q, s: m.s }; }) };
      cenaVento();
    }

    function atualizar(semRespostas) {
      rosa = soma(d, e.est, e.q);
      e.andar = Math.min(e.andar, e.pisos - 1);
      var faixa = P.querySelector('[data-r="andar"]'); faixa.max = e.pisos - 1; faixa.value = e.andar;
      var z = 1.5 + 3 * e.andar, t = TERRENO[e.ter], fator = t[0] * Math.pow(Math.max(z, 3), t[1]);
      var dir = dirAtual(), top = 0; rosa.p.forEach(function (p, i) { if (p > rosa.p[top]) top = i; });
      $("andar").textContent = andar(e.andar); $("pisos").textContent = e.pisos; $("recuo").textContent = String(e.recuo).replace(".", ",") + " m";
      var vm = 0, pt = 0; rosa.p.forEach(function (p, i) { vm += p * rosa.v[i]; pt += p; }); vm = pt ? vm / pt : 0;
      var trio = rosa.p[(top + 15) % 16] + rosa.p[top] + rosa.p[(top + 1) % 16], mx = rosa.p[top] || 1;
      svg.innerHTML = '<circle cx="60" cy="60" r="46" class="vt-anel"/>' + rosa.p.map(function (p, i) {
        return '<path d="' + setor(46 * p / mx, i) + '" class="' + (i === dir ? "on" : "") + '"/><path d="' + setor(46, i) + '" class="vt-toque" data-dir="' + i + '"><title>' + R16[i] + " " + pc(p) + "</title></path>";
      }).join("") + ["N", "L", "S", "O"].map(function (l, i) { return '<text x="' + [60, 114, 60, 6][i] + '" y="' + [10, 63, 118, 63][i] + '">' + l + "</text>"; }).join("");
      $("rosa").innerHTML = "<div><b>" + R16[top] + "</b><span>de onde mais venta: " + pc(rosa.p[top]) + " das horas (" + pc(trio) + " com os rumos vizinhos)</span></div><div><b>" + ms(vm * fator).replace(" m/s", "") + "</b><span>m/s na janela</span></div><div><b>" + pc(rosa.calma) + "</b><span>do tempo parado</span></div>";
      e.vel = Math.max(0.35, Math.min(2.5, (e.dir == null ? vm : rosa.v[dir] || vm) * fator / 1.6));
      if (e.est) { var an = soma(d, 0, e.q); e.vel = Math.max(0.35, Math.min(2.5, e.vel * ampliar(mediaV(rosa), mediaV(an)) * ampliar(1 - rosa.calma, 1 - an.calma))); }
      var recorte = (e.est ? ["", "Verão", "Outono", "Inverno", "Primavera"][e.est] : "Ano inteiro") + (e.q ? ", " + QUANDO[e.q][0].toLowerCase() : "");
      $("leg").textContent = e.dir == null ? recorte + ": " + misturaAtual().slice(0, 3).map(function (m) { return R16[m.i] + " " + pc(rosa.p[m.i]); }).join(" · ") : "Só o vento de " + R16[dir] + " (" + pc(rosa.p[dir]) + " das horas)";
      $("ampl").hidden = !(e.est && e.dir == null);
      horas();
      progresso(); pedirVista();
      if (!semRespostas && feitos) respostas();
      else if (!feitos) { $("janelas").textContent = "Calculando…"; $("viz").textContent = "Calculando…"; $("fach").innerHTML = ""; res = null; cenaPredios(); }
      pedirQuadro();
    }
    function respostas() {
      res = fach.map(function (f) { return avaliar(f, e.andar); });
      var idx = fach.map(function (_, i) { return i; }).sort(function (a, b) { return res[b].chega - res[a].chega || res[b].bate - res[a].bate; });
      var a = idx[0], saida = null, melhor = 0.05;
      fach.forEach(function (f, i) { var nota = -Math.cos((f.az - fach[a].az) * RAD) * 0.4 + res[i].sai; if (i !== a && Math.cos((f.az - fach[a].az) * RAD) < 0.3 && nota > melhor) { melhor = nota; saida = i; } });
      var j;
      if (!rosa.n) j = "Não há horas medidas neste recorte. Troque a estação ou o horário.";
      else if (res[a].chega < 0.15) j = "<b>Pouco vento no " + andar(e.andar) + "</b> (" + pc(res[a].chega) + " na " + fach[a].rumo + "). Suba, recue mais ou abra uma saída alta.";
      else if (e.q === 6 || e.q === 7) j = (e.q === 7 ? "Com chuva" : "No frio") + ", o vento bate mais na fachada <b>" + fach[a].rumo + "</b>: proteja ali (beiral, veneziana, esquadria que vede).";
      else j = "Entrada de ar na fachada <b>" + fach[a].rumo + "</b>" + (saida != null ? ", saída na <b>" + fach[saida].rumo + "</b> (ventilação cruzada)" : "") + ". Quartos na entrada, cozinha e banho na saída.";
      $("janelas").innerHTML = j + (feitos < 16 ? "<small>Parcial: " + feitos + " de 16 rumos calculados.</small>" : "");
      $("fach").innerHTML = idx.map(function (i) {
        var r = res[i];
        return '<button type="button" class="vt-fach" data-f="' + i + '" aria-pressed="' + (e.sel === i) + '"><span><b>' + fach[i].rumo + "</b> " + Math.round(fach[i].c) + ' m</span><span class="vt-barra"><i style="width:' + pc(r.bate) + '"></i><em style="width:' + pc(r.chega) + ';background:rgb(' + rampa(r.chega / ESCALA).map(function (v) { return Math.round(v * 255); }) + ')"></em></span><span>' + pc(r.chega) + "</span></button>";
      }).join("") + "<small>Barra clara: sem vizinhos. Toque para ver a fachada.</small>";

      var i = e.sel != null && res[e.sel] ? e.sel : a, r = res[i], perda = r.bate ? 1 - r.chega / r.bate : 0, livre = null, n;
      for (n = e.andar + 1; n < e.pisos && perda > 0.1; n++) { var q = avaliar(fach[i], n); if (q.chega >= 0.9 * q.bate) { livre = n; break; } }
      culpado = perda > 0.1 ? r.culpado : -1;
      var onde = "";
      if (culpado >= 0) { var b = viz[culpado], az = (Math.atan2(b.cx - cx, b.cy - cy) / RAD + 360) % 360; onde = " O que mais pesa é o prédio de <b>" + Math.round(b.h) + " m</b> a " + Math.round(Math.hypot(b.cx - cx, b.cy - cy)) + " m, a " + NOME[Math.round(az / 45) % 8] + " (translúcido no modelo)."; }
      $("viz").innerHTML = !r.bate ? "O vento deste recorte não bate na fachada " + fach[i].rumo + "." :
        perda <= 0.1 ? "Fachada <b>" + fach[i].rumo + "</b>: praticamente livre no " + andar(e.andar) + " (perde " + pc(Math.max(0, perda)) + ")." :
          "Fachada <b>" + fach[i].rumo + "</b>: os vizinhos tiram <b>" + pc(perda) + "</b> do vento que chegaria no " + andar(e.andar) + "." + onde + (livre != null ? " Fica quase livre a partir do <b>" + andar(livre) + "</b>." : e.andar < e.pisos - 1 ? " Continua tapada até o topo do volume." : "");
      cenaPredios(); pedirQuadro();
      if (o.aoMudar) o.aoMudar(estado());
    }
    function horas() {
      var h = [], s, hh, pior = [0, 0], melhor = [1, 0];
      for (hh = 0; hh < 24; hh++) {
        var nn = 0, cc = 0; for (s = 0; s < 4; s++) if (!e.est || s === e.est - 1) { nn += d.hora[s][hh][0]; cc += d.hora[s][hh][1]; }
        if (cc / nn > pior[0]) pior = [cc / nn, hh];
        if (cc / nn < melhor[0]) melhor = [cc / nn, hh];
      }
      for (s = 0; s < 4; s++) {
        var cel = "";
        for (hh = 0; hh < 24; hh++) { var x = d.hora[s][hh], vel = x[2] / x[0] * NO; cel += '<i style="opacity:' + Math.max(0.06, Math.min(1, (vel - 0.8) / 2.7)).toFixed(2) + '" title="' + ESTS[s + 1] + " " + hh + "h: " + ms(vel) + " no aeroporto, parado " + pc(x[1] / x[0]) + '"></i>'; }
        h.push('<div class="vt-linha' + (e.est === s + 1 ? " on" : "") + '"><span>' + ESTS[s + 1] + "</span>" + cel + "</div>");
      }
      $("horas").innerHTML = h.join("") + '<div class="vt-linha vt-eixo"><span></span><b>0h</b><b>6h</b><b>12h</b><b>18h</b></div>';
      $("quando").innerHTML = "Venta mais às <b>" + melhor[1] + "h</b>, menos às <b>" + pior[1] + "h</b> (parado " + pc(pior[0]) + ").";
      var c = d.confins.anual, ct = 3; for (s = 4; s < 19; s++) if (c[s] > c[ct]) ct = s;
      $("confins").textContent = "Comparação: em " + d.confins.estacao + " o rumo mais comum no ano é " + R16[ct - 3] + " (" + pc(c[ct] / c[0]) + "), com ar parado em " + pc(c[1] / c[0]) + " das horas. O seu lote pode diferir dos dois.";
    }
    function estado() { return { estacao: e.est, quando: e.q, andar: e.andar, direcao: e.dir, calma: rosa.calma, rumosCalculados: feitos, ms: medida, worker: motorV.worker, fios: motores.length, fachadas: (res || []).map(function (r, i) { return { rumo: fach[i].rumo, bate: r.bate, chega: r.chega }; }) }; }

    /* ---- cena 3D ---- */
    function tri(v, a, b, c, cor) { v.push(a[0], a[1], a[2], cor[0], cor[1], cor[2], b[0], b[1], b[2], cor[0], cor[1], cor[2], c[0], c[1], c[2], cor[0], cor[1], cor[2]); }
    function quad(v, a, b, z0, z1, cor) { var p = [a[0], a[1], z0], q = [b[0], b[1], z0], r = [b[0], b[1], z1], s = [a[0], a[1], z1]; tri(v, p, q, r, cor); tri(v, p, r, s, cor); }
    function linha(l, a, b, cor) { l.push(a[0], a[1], a[2], cor[0], cor[1], cor[2], b[0], b[1], b[2], cor[0], cor[1], cor[2]); }
    function prisma(v, l, anel, h, cor) {
      anel.forEach(function (a, i) { var b = anel[(i + 1) % anel.length]; quad(v, a, b, 0, h, cor); linha(l, [a[0], a[1], h], [b[0], b[1], h], COR.aresta); linha(l, [a[0], a[1], 0], [a[0], a[1], h], COR.aresta); });
      triangular(anel).forEach(function (t) { tri(v, [anel[t[0]][0], anel[t[0]][1], h], [anel[t[1]][0], anel[t[1]][1], h], [anel[t[2]][0], anel[t[2]][1], h], cor); });
    }
    function cenaPredios() {
      if (!gl) return;
      var v = [], l = [], chao = [], fantasma = [], B = R * 4;
      tri(chao, [cx - B, cy - B, -0.3], [cx + B, cy - B, -0.3], [cx + B, cy + B, -0.3], COR.chao); tri(chao, [cx - B, cy - B, -0.3], [cx + B, cy + B, -0.3], [cx - B, cy + B, -0.3], COR.chao);
      triangular(lote).forEach(function (t) { tri(chao, [lote[t[0]][0], lote[t[0]][1], 0], [lote[t[1]][0], lote[t[1]][1], 0], [lote[t[2]][0], lote[t[2]][1], 0], COR.lote); });
      lote.forEach(function (a, i) { var b = lote[(i + 1) % lote.length]; linha(l, [a[0], a[1], 0.15], [b[0], b[1], 0.15], COR.terra); });
      viz.forEach(function (b) { prisma(b.id === culpado ? fantasma : v, l, b.anel, b.h, b.id === culpado ? COR.culpa : COR.viz); });   // o que mais bloqueia fica translúcido
      alem.forEach(function (b) { prisma(v, l, b.anel, b.h, COR.viz); });
      /* o volume no lote: cada andar de cada fachada com a cor do vento que chega ali */
      var vistas = {};
      fach.forEach(function (f, n) {
        for (var p = 0; p < e.pisos; p++) {
          var cor = res ? rampa(avaliar(f, p).chega / ESCALA) : COR.lote;
          if (!claro) cor = cor.map(function (x) { return x * 0.85; });
          f.arestas.forEach(function (q) { quad(v, q.a, q.b, p * 3, p * 3 + 2.82, cor); quad(v, q.a, q.b, p * 3 + 2.82, p * 3 + 3, COR.terra); });
        }
        f.arestas.forEach(function (q) {
          vistas[q.a + "|" + q.b] = 1;
          var z0 = e.andar * 3, fora = function (p, z) { return [p[0] + q.nx * 0.12, p[1] + q.ny * 0.12, z]; };
          var c = COR.terra;
          linha(l, fora(q.a, z0), fora(q.b, z0), c); linha(l, fora(q.a, z0 + 3), fora(q.b, z0 + 3), c);
          if (e.sel === n) { linha(l, fora(q.a, 0), fora(q.a, H), c); linha(l, fora(q.b, 0), fora(q.b, H), c); }
        });
      });
      obra.forEach(function (a, i) {
        var b = obra[(i + 1) % obra.length];
        if (!vistas[a + "|" + b]) quad(v, a, b, 0, H, COR.lote);
        linha(l, [a[0], a[1], H], [b[0], b[1], H], COR.terra); linha(l, [a[0], a[1], 0], [a[0], a[1], H], COR.terra);
      });
      triangular(obra).forEach(function (t) { tri(v, [obra[t[0]][0], obra[t[0]][1], H], [obra[t[1]][0], obra[t[1]][1], H], [obra[t[2]][0], obra[t[2]][1], H], COR.lote); });
      solta(gl, G.x); G.x = malha(gl, fantasma, [3, 3]); solta(gl, G.v); solta(gl, G.l); solta(gl, G.chao);
      G.v = malha(gl, v, [3, 3]); G.l = malha(gl, l, [3, 3]); G.chao = malha(gl, chao, [3, 3]);
      rotulos = fach.map(function (f, n) {
        var m = Math.hypot(f.sx, f.sy) || 1;
        return { p: [f.mx + f.sx / m * 2, f.my + f.sy / m * 2, H + 1], nx: f.sx / m, ny: f.sy / m, txt: f.rumo + (res ? " " + pc(res[n].chega) : "") };
      });
      $("rotulos").innerHTML = rotulos.map(function (r) { return "<span>" + r.txt + "</span>"; }).join("");
      ultChave = "";   // rótulos novos: reposiciona no próximo quadro
    }
    var rotulos = [], nasceu = 0;
    function cenaVento() {
      if (!gl) return;
      var v = [], n_ = 0;
      vista.partes.forEach(function (parte) {
        var p = parte.v.linhas, ini = parte.v.ini;
        for (var q = 0; q + 1 < ini.length; q++) {
          if ((q * 0.754877) % 1 >= parte.q) continue;   // sorteio fixo: a mesma época dá sempre o mesmo desenho
          var a = ini[q], b = ini[q + 1], fase = (++n_ * 0.618) % 1, emenda = v.length > 0;
          for (var i = a; i < b; i++) {
            var o0 = i * 6, o1 = Math.min(b - 1, i + 1) * 6, ob = Math.max(a, i - 1) * 6;
            var x = p[o0], y = p[o0 + 1], z = p[o0 + 2], tau = p[o0 + 5] / parte.s + fase * 34;
            var nx = x + p[o1] - p[ob], ny = y + p[o1 + 1] - p[ob + 1], nz = z + p[o1 + 2] - p[ob + 2];
            // emenda com a linha anterior: repete o último vértice dela e o primeiro desta (triângulos de área zero, não aparecem)
            if (emenda) { v.push.apply(v, v.slice(v.length - 10)); v.push(x, y, z, nx, ny, nz, -1, p[o0 + 3], p[o0 + 4], tau); emenda = false; }
            for (var s = -1; s <= 1; s += 2) v.push(x, y, z, nx, ny, nz, s, p[o0 + 3], p[o0 + 4], tau);
          }
        }
      });
      // todas as linhas numa tira só: uma chamada de desenho por quadro em vez de uma por linha (cada linha tem nº par de
      // vértices e a emenda soma 2, então a face de cada triângulo fica igual)
      solta(gl, G.fv); G.fv = G.f; G.fvN = G.trechos || [];   // o desenho anterior se desfaz enquanto o novo surge
      G.f = malha(gl, v, [3, 3, 4]); G.trechos = v.length ? [[0, v.length / 10]] : [];
      var base = vista.base;
      /* corte de velocidade */
      var n = base.n, c = new Uint8Array(n * n * 4), cr = base.corte;
      for (var k = 0; k < n * n; k++) {
        if (cr[k] < 0) continue;
        var cor = rampa((cr[k] - 0.15) / 1.0), al = 0.6;
        c.set([cor[0] * al * 255, cor[1] * al * 255, cor[2] * al * 255, al * 255], k * 4);
      }
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (f) { gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR); });
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (f) { gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE); });
      var canto = function (s, t) { var S_ = s * base.A, T = t * base.A; return [cx + S_ * base.fx - T * base.fy, cy + S_ * base.fy + T * base.fx, base.z, (s + 1) / 2, (t + 1) / 2]; };
      solta(gl, G.c); G.c = malha(gl, [].concat(canto(-1, -1), canto(1, -1), canto(1, 1), canto(-1, -1), canto(1, 1), canto(-1, 1)), [3, 2]);
      nasceu = performance.now(); M.setAttribute("data-pronto", "1"); pedirQuadro();
    }

    /* ---- quadro ---- */
    var fila = 0, visivel = true, forcaCorte = 0, antes = 0, fases = 0;
    var parado = ({ matches: false });
    function pedirQuadro() { if (!fila && !morto && gl) fila = requestAnimationFrame(quadro); }
    function quadro(t) {
      fila = 0; if (morto || !visivel || document.hidden) { antes = 0; return; }
      var dt = antes ? Math.min(60, t - antes) : 16; antes = t;
      var movendo = false;
      if (camAlvo) {
        var k = 1 - Math.exp(-dt / 110), da = ((camAlvo.az - cam.az + 540) % 360) - 180;
        cam.az += da * k; cam.el += (camAlvo.el - cam.el) * k; cam.zoom += (camAlvo.zoom - cam.zoom) * k;
        if (Math.abs(da) < 0.2 && Math.abs(camAlvo.el - cam.el) < 0.2) { cam.az = camAlvo.az; cam.el = camAlvo.el; cam.zoom = camAlvo.zoom; camAlvo = null; } else movendo = true;
      }
      var querCorte = (e.corte == null ? cam.el > 75 : e.corte) ? 1 : 0;
      forcaCorte += (querCorte - forcaCorte) * (1 - Math.exp(-dt / 140));
      if (Math.abs(querCorte - forcaCorte) > 0.01) movendo = true; else forcaCorte = querCorte;
      if (querCorte !== ultCorte) { ultCorte = querCorte; M.querySelector("[data-corte]").setAttribute("aria-pressed", !!querCorte); }
      if (!parado.matches) fases = (fases + dt / 2100 * (e.vel || 1)) % 1;

      var W = M.clientWidth, Ht = M.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (tela.width !== Math.round(W * dpr) || tela.height !== Math.round(Ht * dpr)) { tela.width = Math.round(W * dpr); tela.height = Math.round(Ht * dpr); }
      var asp = W / Ht || 1, meia = R * 0.68 / cam.zoom, mL = asp < 1 ? meia : meia * asp, mA = asp < 1 ? meia / asp : meia;
      var az = cam.az * RAD, el = cam.el * RAD, dir = [-Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)];
      var alvoZ = Math.min(H, 30) * 0.3;
      var m = paralela([cx + pan[0], cy + pan[1], alvoZ], dir, mL, mA, R * 12);
      if (CAM) m[12] += 2 * CAM.desloc(M) / Math.max(1, W);   // ao lado, o lote no meio da parte que a ficha não cobre
      gl.viewport(0, 0, tela.width, tela.height); gl.clearColor(COR.fundo[0], COR.fundo[1], COR.fundo[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
      gl.useProgram(S.m.p); gl.uniformMatrix4fv(S.m.u.cam, false, m); gl.uniform1f(S.m.u.alfa, 1);
      function des(x, modo, chapado) { if (!x) return; gl.uniform1f(S.m.u.chapado, chapado); gl.bindVertexArray(x.a); gl.drawArrays(modo, 0, x.n); }
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 2);
      des(G.chao, gl.TRIANGLES, 1); des(G.v, gl.TRIANGLES, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      des(G.l, gl.LINES, 1);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniform1f(S.m.u.alfa, 0.42); des(G.x, gl.TRIANGLES, 0);
      if (G.c && forcaCorte > 0.01) { gl.useProgram(S.t.p); gl.uniformMatrix4fv(S.t.u.cam, false, m); gl.uniform1f(S.t.u.forca, forcaCorte); gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindVertexArray(G.c.a); gl.drawArrays(gl.TRIANGLES, 0, 6); }
      if (G.f) {
        var surge = Math.min(1, (t - nasceu) / 450); if (surge < 1) movendo = true;
        gl.useProgram(S.f.p); gl.uniformMatrix4fv(S.f.u.cam, false, m); gl.uniform2f(S.f.u.tela, W / 2, Ht / 2); gl.uniform1f(S.f.u.larg, W < 500 ? 1.7 : 2.1);
        gl.uniform1f(S.f.u.hora, fases); gl.uniform1f(S.f.u.forca, Math.max(0, surge) * (parado.matches ? 0.8 : 1));
        gl.uniform3fv(S.f.u.lento, COR.lento); gl.uniform3fv(S.f.u.rapido, COR.rapido); gl.uniform3fv(S.f.u.volta, COR.volta);
        gl.bindVertexArray(G.f.a); G.trechos.forEach(function (tr) { gl.drawArrays(gl.TRIANGLE_STRIP, tr[0], tr[1]); });
        if (G.fv && surge < 1) { gl.uniform1f(S.f.u.forca, 1 - surge); gl.bindVertexArray(G.fv.a); G.fvN.forEach(function (tr) { gl.drawArrays(gl.TRIANGLE_STRIP, tr[0], tr[1]); }); }
      }
      gl.depthMask(true); gl.bindVertexArray(null);
      // rótulos e agulha só mudam com a câmera ou o tamanho: com a câmera parada (o vento segue correndo) não se mexe no DOM
      var chave = pan + "," + cam.az + "," + cam.el + "," + cam.zoom + "," + W + "," + Ht + "," + rotulos.length;
      if (chave !== ultChave) { ultChave = chave; posicionar(m, dir, W, Ht); }
      if (movendo || (G.f && !parado.matches)) pedirQuadro(); else antes = 0;
    }
    var ultChave = "", ultCorte = null;
    function posicionar(m, dir, W, Ht) {
      var spans = $("rotulos").children;
      rotulos.forEach(function (r, i) {
        var p = r.p, x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], sp = spans[i];
        if (!sp) return;
        var deFrente = r.nx * dir[0] + r.ny * dir[1] > -0.25 || cam.el > 70;
        sp.style.opacity = deFrente ? 1 : 0;
        sp.style.transform = "translate(" + ((x + 1) * W / 2) + "px," + ((1 - y) * Ht / 2) + "px) translate(-50%,-100%)";
      });
      $("agulha").setAttribute("transform", "rotate(" + (-cam.az) + ")");
    }

    /* ---- eventos ---- */
    function deFrenteAoVento() { return (dirAtual() * 22.5 + 238) % 360; }   // perspectiva do lado de onde o vento chega
    function olhar(az, el, zoom) { camAlvo = { az: (az + 360) % 360, el: el, zoom: zoom == null ? cam.zoom : zoom }; pedirQuadro(); }
    function clique(ev) {
      var t = ev.target, b = t.closest("[data-v]"), f = t.closest("[data-f]"), dr = t.getAttribute("data-dir");
      if (b) {
        var g = b.parentNode.getAttribute("data-g"); e[g] = +b.getAttribute("data-v");
        [].forEach.call(b.parentNode.children, function (x) { x.setAttribute("aria-pressed", x === b); });
        if (g === "ter") return novaCena();
        e.dir = null; atualizar();
      } else if (f) {
        var i = +f.getAttribute("data-f"); e.sel = e.sel === i ? null : i;
        e.dir = e.sel == null ? null : { N: 0, L: 4, S: 8, O: 12 }[fach[i].rumo]; atualizar();   // o desenho passa a mostrar o vento de frente para esta fachada
        if (e.sel != null) olhar(fach[i].az + 180 + 28, 30);   // olha a fachada de frente, um pouco de lado
        respostas();
      } else if (dr != null) { e.dir = +dr; atualizar(); }
    }
    var espera = 0;
    function faixa(ev) {
      if (ev.target.hasAttribute("data-q")) { e.q = +ev.target.value; e.dir = null; return atualizar(); }
      var k = ev.target.getAttribute("data-r"); if (!k) return; e[k] = +ev.target.value; clearTimeout(espera);
      if (k === "andar") { $("andar").textContent = andar(e.andar); espera = setTimeout(atualizar, 70); }
      else { $(k).textContent = k === "pisos" ? e.pisos : String(e.recuo).replace(".", ",") + " m"; espera = setTimeout(novaCena, 280); }
    }
    function botoes(ev) {
      var b = ev.target.closest("button"); if (!b) return;
      if (b.hasAttribute("data-norte")) olhar(0, cam.el);
      else if (b.hasAttribute("data-zoom")) olhar(cam.az, cam.el, Math.max(0.5, Math.min(6, (camAlvo || cam).zoom * +b.getAttribute("data-zoom"))));
      else if (b.hasAttribute("data-corte")) { e.corte = b.getAttribute("aria-pressed") !== "true"; pedirQuadro(); }
      else if (b.hasAttribute("data-vista")) {
        var topo = b.getAttribute("data-vista") === "topo"; e.corte = null;
        olhar(topo ? 0 : deFrenteAoVento(), topo ? 89.9 : (CAM ? CAM.el : 47), CAM ? zoom0 : topo ? 1 : 1.12);
        [].forEach.call(M.querySelectorAll("[data-vista]"), function (x) { x.setAttribute("aria-pressed", x === b); });
      }
    }
    function roda(ev) { ev.preventDefault(); camAlvo = null; cam.zoom = Math.max(0.5, Math.min(6, cam.zoom * Math.exp(-ev.deltaY * 0.0012))); pedirQuadro(); }
    function tecla(ev) {
      var k = ev.key, c = camAlvo || cam;
      if (k === "ArrowLeft") olhar(c.az - 12, c.el); else if (k === "ArrowRight") olhar(c.az + 12, c.el);
      else if (k === "ArrowUp") olhar(c.az, Math.min(89.9, c.el + 10)); else if (k === "ArrowDown") olhar(c.az, Math.max(10, c.el - 10)); else return;
      ev.preventDefault();
    }
    P.addEventListener("click", clique); P.addEventListener("input", faixa); M.addEventListener("click", botoes);
    /* toque: um dedo move, dois giram, inclinam e aproximam (gabmapa.js) */
    function zoomar(f) { camAlvo = null; cam.zoom = Math.max(0.5, Math.min(6, cam.zoom * f)); pedirQuadro(); }
    window.GabMapa.gestos(tela, {
      mover: function (dx, dy) {
        var k = 2 * R * 0.68 / cam.zoom / Math.max(1, Math.min(M.clientWidth, M.clientHeight)), a = cam.az * RAD, se = Math.max(0.35, Math.sin(cam.el * RAD));
        pan[0] += (-Math.cos(a) * dx + Math.sin(a) * dy / se) * k; pan[1] += (Math.sin(a) * dx + Math.cos(a) * dy / se) * k; camAlvo = null; pedirQuadro();
      },
      girar: function (a, e) { camAlvo = null; cam.az = (cam.az + a + 360) % 360; cam.el = Math.max(10, Math.min(89.9, cam.el + e)); pedirQuadro(); },
      zoom: zoomar
    });
    M.classList.add("gm-vista");
    [].forEach.call(M.querySelectorAll(":scope > .gm-ctl"), function (x) { x.remove(); });
    var ctlVento = window.GabMapa.controles(M, {
      zoom: function (f) { olhar(cam.az, cam.el, Math.max(0.5, Math.min(6, (camAlvo || cam).zoom * f))); },
      tres: function () { return (camAlvo || cam).el < 80; },
      alternar3D: function () { var b = M.querySelector('[data-vista="' + ((camAlvo || cam).el < 80 ? "topo" : "iso") + '"]'); if (b) b.click(); },
      cheio: function () { window.GabMapa.telaCheia(M, function (on) { ctlVento.cheio(on); setTimeout(pedirQuadro, 60); }); }
    });
    tela.addEventListener("wheel", roda, { passive: false }); tela.addEventListener("keydown", tecla);
    function volta() { antes = 0; pedirQuadro(); }
    document.addEventListener("visibilitychange", volta);
    var ro = window.ResizeObserver && new ResizeObserver(volta); if (ro) ro.observe(M);
    var io = window.IntersectionObserver && new IntersectionObserver(function (x) { visivel = x[x.length - 1].isIntersecting; volta(); }); if (io) io.observe(M);
    function trocaTema() { tema(); if (gl) { cenaPredios(); pedirQuadro(); } }
    var mo = new MutationObserver(trocaTema); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tema"] });
    var mq = window.matchMedia("(prefers-color-scheme: dark)"); if (mq.addEventListener) mq.addEventListener("change", trocaTema);

    tema(); rosa = soma(d, 0, 0); cam.az = deFrenteAoVento(); novaCena();
    /* imagem da vista atual, com o rumo e o aviso escritos embaixo (o botão "Baixar este estudo") */
    function png(entregar) {
      var P_ = window.GabaritoPrancha;
      if (!gl || !G.f || !P_) return false;
      nasceu = -1e9; antes = 0; var vis = visivel; visivel = true; quadro(performance.now()); visivel = vis;
      var foto = document.createElement("canvas"); foto.width = tela.width; foto.height = tela.height;
      var f = foto.getContext("2d"); f.fillStyle = getComputedStyle(M).backgroundColor; f.fillRect(0, 0, foto.width, foto.height); f.drawImage(tela, 0, 0);
      var az = cam.az * RAD, el = cam.el * RAD, u = Math.max(1, foto.width / 1200);
      P_.norte(f, foto.width - 80 * u, 80 * u, 56 * u, -Math.sin(az), -Math.cos(az) * Math.sin(el));
      var recorte = $("leg").textContent, ampl = !$("ampl").hidden;
      var nums = [].map.call($("rosa").children, function (d) { var b = d.querySelector("b").textContent, t = d.querySelector("span").textContent; return [t === "m/s na janela" ? b + " m/s" : b, t === "m/s na janela" ? "na janela" : t.replace(/ das horas.*$/, " das horas")]; });
      var fachadas = (res || []).map(function (r, i) { return { nome: fach[i].rumo, m: Math.round(fach[i].c), bate: r.bate, chega: r.chega }; }).sort(function (a, b) { return b.chega - a.chega || b.bate - a.bate; }).slice(0, 6);
      var larg = 2200, hFoto = Math.min(1500, Math.round(larg * foto.height / foto.width)), lFoto = Math.round(hFoto * foto.width / foto.height), hBaixo = 640;
      P_.montar({
        largura: 2400, estudo: "Estudo de vento", sub: recorte, dataRotulo: "Medições", data: d.periodo, numeros: nums, alto: hFoto + 40 + hBaixo,
        miolo: function (g, x, y, l) {
          var C = P_.COR, xf = x + (l - lFoto) / 2;
          g.drawImage(foto, xf, y, lFoto, hFoto); g.strokeStyle = C.tinta; g.lineWidth = 2; g.strokeRect(xf, y, lFoto, hFoto);
          var y0 = y + hFoto + 80;
          function tit(t, x) { g.fillStyle = C.tinta; g.font = "700 40px " + P_.SERIF; g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(t, x, y0); }
          tit("De onde vem", x);
          var cx = x + 300, cy = y0 + 310, R0 = 220, mx = Math.max.apply(null, rosa.p) || 1;
          g.strokeStyle = C.linha; g.lineWidth = 2; [0.5, 1].forEach(function (q) { g.beginPath(); g.arc(cx, cy, R0 * q, 0, 7); g.stroke(); });
          rosa.p.forEach(function (p, i) {
            var a0 = (i * 22.5 - 100) * RAD, a1 = (i * 22.5 - 80) * RAD;
            g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R0 * p / mx, a0, a1); g.closePath(); g.fillStyle = C.tinta; g.fill();
          });
          g.fillStyle = C.tinta; g.font = "700 30px " + P_.SERIF; g.textAlign = "center";
          [["N", 0, -1], ["L", 1, 0], ["S", 0, 1], ["O", -1, 0]].forEach(function (q) { g.fillText(q[0], cx + q[1] * (R0 + 30), cy + q[2] * (R0 + 30)); });
          var xa = x + 720, wa = l - 720;
          tit("Vento em cada fachada", xa);
          if (!fachadas.length) { g.font = "400 30px " + P_.SANS; g.fillStyle = C.tinta2; g.fillText("Não verificado: o cálculo ainda não terminou.", xa, y0 + 70); return; }
          fachadas.forEach(function (q, i) {
            var yy = y0 + 84 + i * 76, xb = xa + 250, wb = wa - 400;
            g.textAlign = "left"; g.fillStyle = C.tinta; g.font = "700 34px " + P_.SERIF; g.fillText(q.nome, xa, yy);
            g.fillStyle = C.tinta2; g.font = "400 28px " + P_.SANS; g.fillText(q.m + " m", xa + 110, yy);
            g.fillStyle = C.vivo; g.fillRect(xb, yy - 18, wb, 36);
            g.fillStyle = C.linha; g.fillRect(xb, yy - 18, wb * Math.min(1, q.bate), 36);
            g.fillStyle = "rgb(" + rampa(q.chega / ESCALA).map(function (v) { return Math.round(v * 255); }) + ")"; g.fillRect(xb, yy - 18, wb * Math.min(1, q.chega), 36);
            g.strokeStyle = C.tinta; g.lineWidth = 1.5; g.strokeRect(xb, yy - 18, wb * Math.min(1, q.chega), 36);
            g.textAlign = "right"; g.fillStyle = C.tinta; g.font = "700 38px " + P_.SERIF; g.fillText(pc(q.chega), xa + wa, yy);
          });
          g.textAlign = "left"; g.fillStyle = C.tinta2; g.font = "400 26px " + P_.SANS; g.fillText("Barra clara: sem vizinhos.", xa, y0 + 84 + fachadas.length * 76 + 6);
        },
        legenda: function (g, x, y) {
          var gr = g.createLinearGradient(x + 200, 0, x + 800, 0);
          RAMPA.forEach(function (c, i) { gr.addColorStop(i / 4, "rgb(" + c.map(function (v) { return Math.round(v * 255); }) + ")"); });
          g.fillStyle = P_.COR.tinta; g.font = "400 30px " + P_.SANS; g.fillText("pouco vento", x, y);
          g.fillStyle = gr; g.fillRect(x + 200, y - 16, 600, 32); g.fillStyle = P_.COR.tinta; g.fillText("muito", x + 820, y);
          g.fillText("Simulação simplificada, não é CFD", x + 1040, y);
        },
        fontes: ["Vento: " + d.fonte + ", " + d.estacao + ", " + d.periodo + ". gabaritoarq.com.br"],
        aviso: "Ilustração para estudo preliminar: não é CFD e não foi comparada com túnel de vento nem medição." + (ampl ? " Diferença entre épocas ampliada no desenho." : "")
      }).then(function (c) { c.toBlob(function (b) { if (b) entregar(b, "gabarito-vento.png"); }, "image/png"); });
      return true;
    }
    return {
      png: png,
      estado: estado,
      destruir: function () {
        morto = true; fila16 = []; motores.forEach(function (x) { x.fim(); }); motorV.fim(); cancelAnimationFrame(fila); clearTimeout(espera);
        P.removeEventListener("click", clique); P.removeEventListener("input", faixa); M.removeEventListener("click", botoes); document.removeEventListener("visibilitychange", volta);
        if (ro) ro.disconnect(); if (io) io.disconnect(); mo.disconnect(); if (mq.removeEventListener) mq.removeEventListener("change", trocaTema);
        var x = gl && gl.getExtension("WEBGL_lose_context"); if (x) x.loseContext();
        P.innerHTML = M.innerHTML = ""; P.classList.remove("vt-painel"); M.classList.remove("vt-mapa");
      }
    };
  }
  window.GabaritoVento = { montar: montar, nucleo: { soma: soma, fisica: fisica, recuar: recuar, triangular: triangular } };
})();
