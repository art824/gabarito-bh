/* Gabarito: "Baixar entorno 3D" (lote, prédios do entorno e, no futuro, terreno) em OBJ ou DXF.
   Tudo é montado no navegador, a partir dos mesmos pedaços de prédios do mapa 3D (/predios/14/x/y.pbf):
   o servidor não faz nada e nada é enviado. Carregado por mapa-3d.js só depois que o 3D liga.
   As funções puras ficam em GabaritoExportar.nucleo (testadas em Node, ver notas/gabarito/mapa3d-local). */
(function () {
  "use strict";

  /* ---------- coordenadas: lon/lat -> UTM SIRGAS 2000, fuso 23 S (o mesmo do DXF do lote) ---------- */
  var A = 6378137, F = 1 / 298.257222101, K0 = 0.9996, E0 = 500000, N0 = 10000000, LON0 = -45;
  function utm(lon, lat) {
    var n = F / (2 - F), n2 = n * n, n3 = n2 * n, n4 = n3 * n;
    var Ar = A / (1 + n) * (1 + n2 / 4 + n4 / 64);
    var al = [n / 2 - 2 * n2 / 3 + 5 * n3 / 16, 13 * n2 / 48 - 3 * n3 / 5, 61 * n3 / 240];
    var p = lat * Math.PI / 180, l = (lon - LON0) * Math.PI / 180;
    var s = 2 * Math.sqrt(n) / (1 + n);
    var t = Math.sinh(Math.atanh(Math.sin(p)) - s * Math.atanh(s * Math.sin(p)));
    var xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
    var X = xi, Y = eta;
    for (var j = 1; j <= 3; j++) {
      X += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      Y += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
    }
    return [E0 + K0 * Ar * Y, N0 + K0 * Ar * X];
  }

  /* ---------- pedaços de prédios (vector tiles do Mapbox, sem biblioteca) ---------- */
  function tileDe(lon, lat, z) {
    var n = Math.pow(2, z), r = lat * Math.PI / 180;
    return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)];
  }
  function lonLatDoPonto(z, x, y, px, py, ext) {
    var n = Math.pow(2, z);
    var lon = (x + px / ext) / n * 360 - 180;
    var m = Math.PI - 2 * Math.PI * (y + py / ext) / n;
    return [lon, 180 / Math.PI * Math.atan(Math.sinh(m))];
  }
  // leitor mínimo de protobuf
  function Leitor(buf) { this.b = buf; this.p = 0; }
  Leitor.prototype.varint = function () {
    var r = 0, mul = 1, byte;
    do { byte = this.b[this.p++]; r += (byte & 127) * mul; mul *= 128; } while (byte & 128);
    return r;
  };
  Leitor.prototype.fim = function () { return this.p >= this.b.length; };
  Leitor.prototype.pular = function (tipo) {
    if (tipo === 0) this.varint();
    else if (tipo === 1) this.p += 8;
    else if (tipo === 2) { var n = this.varint(); this.p += n; }   // (this.p += this.varint() leria p antes de avançar)
    else if (tipo === 5) this.p += 4;
    else throw new Error("tipo protobuf " + tipo);
  };
  Leitor.prototype.bytes = function () { var n = this.varint(), s = this.b.subarray(this.p, this.p + n); this.p += n; return s; };
  function valorDe(b) {
    var l = new Leitor(b), v = null;
    while (!l.fim()) {
      var k = l.varint(), campo = k >> 3, tipo = k & 7;
      if (campo === 1) { var u = l.bytes(); v = new TextDecoder().decode(u); }
      else if (campo === 2 && tipo === 5) { v = new DataView(l.b.buffer, l.b.byteOffset + l.p, 4).getFloat32(0, true); l.p += 4; }
      else if (campo === 3 && tipo === 1) { v = new DataView(l.b.buffer, l.b.byteOffset + l.p, 8).getFloat64(0, true); l.p += 8; }
      else if (campo === 4 || campo === 5) v = l.varint();
      else if (campo === 6) { var z = l.varint(); v = (z % 2 ? -(z + 1) / 2 : z / 2); }
      else if (campo === 7) v = !!l.varint();
      else l.pular(tipo);
    }
    return v;
  }
  function decodificarPedaco(buf, z, x, y, quero) {      // quero: {tipo: 2 (linhas) ou 3 (polígonos), camada}; sem ele, polígonos de todas as camadas
    var out = [], t = new Leitor(buf), tipoQ = quero ? quero.tipo : 3;
    while (!t.fim()) {
      var k = t.varint();
      if ((k >> 3) !== 3 || (k & 7) !== 2) { t.pular(k & 7); continue; }
      var camada = new Leitor(t.bytes()), chaves = [], valores = [], feicoes = [], ext = 4096, nomeC = "";
      while (!camada.fim()) {
        var kc = camada.varint(), c = kc >> 3, tp = kc & 7;
        if (c === 1 && tp === 2) nomeC = new TextDecoder().decode(camada.bytes());
        else if (c === 2 && tp === 2) feicoes.push(camada.bytes());
        else if (c === 3 && tp === 2) chaves.push(new TextDecoder().decode(camada.bytes()));
        else if (c === 4 && tp === 2) valores.push(valorDe(camada.bytes()));
        else if (c === 5 && tp === 0) ext = camada.varint();
        else camada.pular(tp);
      }
      if (quero && quero.camada && nomeC !== quero.camada) continue;
      feicoes.forEach(function (fb) {
        var f = new Leitor(fb), id = null, tags = [], tipo = 0, geo = [];
        while (!f.fim()) {
          var kf = f.varint(), cf = kf >> 3, tf = kf & 7;
          if (cf === 1) id = f.varint();
          else if (cf === 2 && tf === 2) { var s = new Leitor(f.bytes()); while (!s.fim()) tags.push(s.varint()); }
          else if (cf === 3) tipo = f.varint();
          else if (cf === 4 && tf === 2) { var g = new Leitor(f.bytes()); while (!g.fim()) geo.push(g.varint()); }
          else f.pular(tf);
        }
        if (tipo !== tipoQ) return;
        var props = {};
        for (var i = 0; i + 1 < tags.length; i += 2) props[chaves[tags[i]]] = valores[tags[i + 1]];
        // geometria: MoveTo/LineTo/ClosePath com deslocamentos em zigue-zague
        var aneis = [], atual = null, px = 0, py = 0, i2 = 0;
        function zz(v) { return v % 2 ? -(v + 1) / 2 : v / 2; }
        while (i2 < geo.length) {
          var cmd = geo[i2] & 7, cnt = geo[i2] >> 3; i2++;
          if (cmd === 7) { if (atual) { aneis.push(atual); atual = null; } continue; }
          for (var q = 0; q < cnt; q++) {
            px += zz(geo[i2++]); py += zz(geo[i2++]);
            if (cmd === 1) { if (atual) aneis.push(atual); atual = []; }
            atual.push(lonLatDoPonto(z, x, y, px, py, ext));
          }
        }
        if (atual) aneis.push(atual);
        out.push({ id: id, props: props, aneis: aneis });
      });
    }
    return out;
  }

  /* ---------- geometria ---------- */
  function areaAssinada(r) {
    var a = 0;
    for (var i = 0, n = r.length; i < n; i++) { var p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
    return a / 2;
  }
  function limpar(r) {                                       // tira ponto repetido e fechamento duplicado
    var o = [];
    r.forEach(function (p) { var u = o[o.length - 1]; if (!u || Math.abs(u[0] - p[0]) > 1e-6 || Math.abs(u[1] - p[1]) > 1e-6) o.push(p); });
    if (o.length > 1) { var a = o[0], b = o[o.length - 1]; if (Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) o.pop(); }
    return o;
  }
  // triangulação de polígono simples (orelhas); anel anti-horário. Devolve trios de índices.
  function triangular(r) {
    var n = r.length, idx = [], tri = [], i;
    if (n < 3) return tri;
    for (i = 0; i < n; i++) idx.push(i);
    function cruz(a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
    function dentro(p, a, b, c) { return cruz(a, b, p) >= -1e-9 && cruz(b, c, p) >= -1e-9 && cruz(c, a, p) >= -1e-9; }
    var guarda = 0;
    while (idx.length > 3 && guarda++ < 10000) {
      var cortou = false;
      for (i = 0; i < idx.length; i++) {
        var ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
        var a = r[ia], b = r[ib], c = r[ic];
        if (cruz(a, b, c) <= 1e-9) continue;                 // vértice reflexo ou colinear
        var ok = true;
        for (var j = 0; j < idx.length; j++) {
          var k = idx[j]; if (k === ia || k === ib || k === ic) continue;
          if (dentro(r[k], a, b, c)) { ok = false; break; }
        }
        if (!ok) continue;
        tri.push([ia, ib, ic]); idx.splice(i, 1); cortou = true; break;
      }
      if (!cortou) { tri.push([idx[0], idx[1], idx[2]]); idx.splice(1, 1); }   // anel torto: segue, sem travar
    }
    if (idx.length === 3) tri.push([idx[0], idx[1], idx[2]]);
    return tri;
  }

  /* ---------- malha: lista de grupos, cada um com vértices [x,y,z] e faces (3 ou 4 índices) ---------- */
  function Malha() { this.v = []; this.f = []; this.ocul = {}; }
  Malha.prototype.ponto = function (x, y, z) { this.v.push([x, y, z]); return this.v.length - 1; };
  Malha.prototype.prisma = function (anel, h, z0) {        // anel em metros, qualquer sentido; z0 = chão
    z0 = z0 || 0;
    var r = limpar(anel);
    if (r.length < 3) return;
    if (areaAssinada(r) < 0) r = r.slice().reverse();
    var i, n = r.length, base = [], topo = [];
    for (i = 0; i < n; i++) { base.push(this.ponto(r[i][0], r[i][1], z0)); topo.push(this.ponto(r[i][0], r[i][1], z0 + h)); }
    for (i = 0; i < n; i++) { var j = (i + 1) % n; this.f.push([base[i], base[j], topo[j], topo[i]]); }
    triangular(r).forEach(function (t) { this.f.push([topo[t[0]], topo[t[1]], topo[t[2]]]); }, this);
  };
  Malha.prototype.placa = function (anel, z) {              // lote: z fixo, ou função (x, y) que segue o chão
    var r = limpar(anel);
    if (r.length < 3) return;
    if (areaAssinada(r) < 0) r = r.slice().reverse();
    var ids = r.map(function (p) { return this.ponto(p[0], p[1], typeof z === "function" ? z(p[0], p[1]) : z); }, this);
    triangular(r).forEach(function (t) { this.f.push([ids[t[0]], ids[t[1]], ids[t[2]]]); }, this);
  };

  /* ---------- borda do recorte: círculo ou quadrado, com o lado liso ---------- */
  function contorno(forma, c, raio, giro) {                 // polígono convexo, sentido anti-horário; giro em graus, horário
    if (forma === "quadrado") {
      var co = Math.cos((giro || 0) * Math.PI / 180), se = Math.sin((giro || 0) * Math.PI / 180);
      return [[-raio, -raio], [raio, -raio], [raio, raio], [-raio, raio]].map(function (q) { return [c[0] + q[0] * co + q[1] * se, c[1] - q[0] * se + q[1] * co]; });
    }
    var p = [];
    for (var i = 0; i < 144; i++) { var a = i / 144 * 2 * Math.PI; p.push([c[0] + raio * Math.cos(a), c[1] + raio * Math.sin(a)]); }
    return p;
  }
  function dentroDaBorda(x, y, forma, c, raio, giro) {
    var dx = x - c[0], dy = y - c[1];
    if (giro && forma === "quadrado") { var co = Math.cos(giro * Math.PI / 180), se = Math.sin(giro * Math.PI / 180), t = dx * co - dy * se; dy = dx * se + dy * co; dx = t; raio += 1e-6; }
    return forma === "quadrado" ? Math.abs(dx) <= raio && Math.abs(dy) <= raio : dx * dx + dy * dy <= raio * raio;
  }
  // corta o polígono pela janela convexa (anti-horária); o z dos pontos novos é interpolado
  function recortar(pol, janela) {
    for (var i = 0; i < janela.length && pol.length; i++) {
      var a = janela[i], b = janela[(i + 1) % janela.length], ex = b[0] - a[0], ey = b[1] - a[1], sai = [];
      var lado = function (p) { return ex * (p[1] - a[1]) - ey * (p[0] - a[0]); };
      for (var k = 0; k < pol.length; k++) {
        var p = pol[k], q = pol[(k + 1) % pol.length], lp = lado(p), lq = lado(q);
        if (lp >= -1e-9) sai.push(p);
        if ((lp > 1e-9 && lq < -1e-9) || (lp < -1e-9 && lq > 1e-9)) {
          var t = lp / (lp - lq), n = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
          if (p.length > 2) n.push(p[2] + (q[2] - p[2]) * t);
          sai.push(n);
        }
      }
      pol = sai;
    }
    return pol;
  }
  // acrescenta o polígono como leque de triângulos, reaproveitando vértices; as diagonais do leque ficam ocultas
  Malha.prototype.leque = function (pol, ids, ocultoA, ocultoZ) {
    var eu = this, v = pol.map(function (p) {
      var k = p[0].toFixed(3) + " " + p[1].toFixed(3) + " " + p[2].toFixed(3);
      return k in ids ? ids[k] : (ids[k] = eu.ponto(p[0], p[1], p[2]));
    });
    for (var i = 1; i + 1 < v.length; i++) {
      if (v[0] === v[i] || v[i] === v[i + 1] || v[0] === v[i + 1]) continue;
      var oc = (i > 1 || ocultoA ? 1 : 0) | (i + 2 < v.length || ocultoZ ? 8 : 0);
      if (oc) this.ocul[this.f.length] = oc;
      this.f.push([v[0], v[i], v[i + 1]]);
    }
  };

  /* rua: faixa de largura w seguindo a linha. Cada pedaço da faixa é cortado pelos MESMOS triângulos do terreno e assenta neles,
     um pouco acima: antes a faixa tinha triângulos próprios e o terreno claro furava o preto. terr = {passo, origem, z(i,j)} ou null. */
  Malha.prototype.fita = function (linha, w, terr, borda, ids) {
    var m = this, ant = null;
    var pts = [], i, j;
    for (i = 0; i + 1 < linha.length; i++) {
      var a = linha[i], b = linha[i + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / 6));
      for (j = 0; j < n; j++) pts.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
    }
    pts.push(linha[linha.length - 1]);
    function por(tri) {
      var area = (tri[1][0] - tri[0][0]) * (tri[2][1] - tri[0][1]) - (tri[1][1] - tri[0][1]) * (tri[2][0] - tri[0][0]);
      if (Math.abs(area) < 1e-6) return;
      if (area < 0) tri = [tri[0], tri[2], tri[1]];
      var corte = recortar(tri.map(function (p) { return [p[0], p[1], 0.03]; }), borda);
      if (corte.length < 3) return;
      if (!terr) return m.leque(corte, ids, true, true);
      var s = terr.passo, ox = terr.origem[0], oy = terr.origem[1], xs = corte.map(function (p) { return p[0] + ox; }), ys = corte.map(function (p) { return p[1] + oy; });
      for (var ci = Math.floor(Math.min.apply(null, xs) / s); ci <= Math.floor(Math.max.apply(null, xs) / s); ci++)
        for (var cj = Math.floor(Math.min.apply(null, ys) / s); cj <= Math.floor(Math.max.apply(null, ys) / s); cj++) {
          var q = [[ci, cj], [ci + 1, cj], [ci + 1, cj + 1], [ci, cj + 1]].map(function (n) { return [n[0] * s - ox, n[1] * s - oy, terr.z(n[0], n[1])]; });
          if (q.some(function (p) { return p[2] === null; })) continue;
          [[q[0], q[1], q[2]], [q[0], q[2], q[3]]].forEach(function (t) {
            var r = recortar(corte, t); if (r.length < 3) return;
            var ux = t[1][0] - t[0][0], uy = t[1][1] - t[0][1], uz = t[1][2] - t[0][2], vx = t[2][0] - t[0][0], vy = t[2][1] - t[0][1], vz = t[2][2] - t[0][2], det = ux * vy - uy * vx;
            m.leque(r.map(function (p) {
              var px = p[0] - t[0][0], py = p[1] - t[0][1], f1 = (px * vy - py * vx) / det, f2 = (ux * py - uy * px) / det;
              return [p[0], p[1], t[0][2] + f1 * uz + f2 * vz + 0.15];
            }), ids, true, true);
          });
        }
    }
    pts.forEach(function (p, k) {
      var q = pts[Math.min(k + 1, pts.length - 1)], o = pts[Math.max(k - 1, 0)], tx = q[0] - o[0], ty = q[1] - o[1], l = Math.hypot(tx, ty) || 1;
      var nx = -ty / l * w / 2, ny = tx / l * w / 2, par = { L: [p[0] + nx, p[1] + ny], R: [p[0] - nx, p[1] - ny] };
      if (ant) { por([ant.L, ant.R, par.R]); por([ant.L, par.R, par.L]); }
      ant = par;
    });
  };

  // de onde veio a altura de cada prédio (campo "f" dos pedaços, ver /predios/meta.json)
  var FONTE_ALTURA = { 0: "altura medida pela Prefeitura (2015)", 1: "altura do OpenStreetMap", 2: "altura estimada pela área construída do IPTU", 3: "sem dado de altura: 2 pavimentos supostos" };
  var FONTE_CURTA = { 0: "PBH2015", 1: "OSM", 2: "estimIPTU", 3: "semDado" };

  /* ---------- escritores ---------- */
  function normaisSuaves(m) {                               // normal média por vértice: superfície lisa nos programas que a usam
    var nv = m.v.map(function () { return [0, 0, 0]; });
    m.f.forEach(function (f) {
      var a = m.v[f[0]], b = m.v[f[1]], c = m.v[f[2]];
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      f.forEach(function (i) { nv[i][0] += nx; nv[i][1] += ny; nv[i][2] += nz; });
    });
    return nv.map(function (n) { var l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1; return [n[0] / l, n[1] / l, n[2] / l]; });
  }
  function escreverOBJ(grupos, cabecalho) {
    var L = cabecalho.map(function (s) { return "# " + s; }), off = 0;
    grupos.forEach(function (g) {
      if (!g.malha.f.length) return;
      var nv = g.suave ? normaisSuaves(g.malha) : null;
      L.push("o " + (g.curto || g.nome));
      g.malha.v.forEach(function (p) { L.push("v " + p[0].toFixed(3) + " " + p[1].toFixed(3) + " " + p[2].toFixed(3)); });
      if (nv) nv.forEach(function (n) { L.push("vn " + n[0].toFixed(3) + " " + n[1].toFixed(3) + " " + n[2].toFixed(3)); });
      g.malha.f.forEach(function (f) { L.push("f " + f.map(function (i) { return (i + 1 + off) + (nv ? "//" + (i + 1 + off) : ""); }).join(" ")); });
      off += g.malha.v.length;
    });
    return L.join("\n") + "\n";
  }
  /* DXF R12 com cabeçalho: $INSUNITS = 6 diz ao programa que a unidade é o metro (sem isso o SketchUp lê polegadas e tudo sai ~40 vezes menor) */
  /* DXF R12: texto sem acento e sem símbolos fora do ASCII */
  function semAcento(s) { return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/©/g, "(c)").replace(/·/g, "-").replace(/²/g, "2").replace(/[^ -~]/g, ""); }
  /* marca (opcional): { cab: linhas do cabeçalho, textos: crédito desenhado, x, y, z, h } na camada GABARITO_FONTES, ao sul do recorte */
  function escreverDXF(grupos, marca) {
    var L = ["0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1009", "9", "$INSUNITS", "70", "6", "9", "$MEASUREMENT", "70", "1", "0", "ENDSEC"];
    var camadas = [], cores = {};
    grupos.forEach(function (g) { if (!(g.camada in cores)) { camadas.push(g.camada); cores[g.camada] = g.aci || 7; } });
    if (marca) {
      camadas.push("GABARITO_FONTES"); cores.GABARITO_FONTES = 8;
      var topo = [];
      marca.cab.forEach(function (s) { topo.push("999", semAcento(s).slice(0, 250)); });
      L = topo.concat(L);
    }
    L.push("0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LAYER", "70", String(camadas.length));
    camadas.forEach(function (c) { L.push("0", "LAYER", "2", c, "70", "0", "62", String(cores[c]), "6", "CONTINUOUS"); });
    L.push("0", "ENDTAB", "0", "ENDSEC");
    function faces(g) {
      g.malha.f.forEach(function (f, fi) {
        var p = f.map(function (i) { return g.malha.v[i]; });
        if (p.length === 3) p.push(p[2]);                    // 3DFACE tem sempre 4 cantos
        L.push("0", "3DFACE", "8", g.camada);
        for (var k = 0; k < 4; k++) {
          L.push(String(10 + k), p[k][0].toFixed(3), String(20 + k), p[k][1].toFixed(3), String(30 + k), p[k][2].toFixed(3));
        }
        var oc = g.malha.ocul && g.malha.ocul[fi];            // aresta diagonal: marcada como invisível
        if (oc) L.push("70", String(oc));
      });
    }
    // cada prédio é um BLOCO com o nome dizendo o que ele é: no SketchUp entra como componente separado
    L.push("0", "SECTION", "2", "BLOCKS");
    grupos.forEach(function (g) {
      if (!g.bloco) return;
      L.push("0", "BLOCK", "8", g.camada, "2", g.curto, "70", "0", "10", "0", "20", "0", "30", "0", "3", g.curto);
      faces(g);
      L.push("0", "ENDBLK", "8", g.camada);
    });
    L.push("0", "ENDSEC", "0", "SECTION", "2", "ENTITIES");
    grupos.forEach(function (g) {
      if (g.bloco) L.push("0", "INSERT", "8", g.camada, "2", g.curto, "10", "0", "20", "0", "30", "0"); else faces(g);
    });
    var sul = Infinity;                                      // ponto mais ao sul da geometria: prédio e terreno passam um pouco do raio
    if (marca) grupos.forEach(function (g) { g.malha.v.forEach(function (p) { sul = Math.min(sul, p[1]); }); });
    if (marca) marca.textos.forEach(function (s, i) {
      L.push("0", "TEXT", "8", "GABARITO_FONTES", "10", marca.x.toFixed(3), "20", (Math.min(marca.y, sul - 3 * marca.h) - i * marca.h * 2).toFixed(3), "30", marca.z.toFixed(3), "40", marca.h.toFixed(2), "1", semAcento(s));
    });
    L.push("0", "ENDSEC", "0", "EOF");
    return L.join("\n") + "\n";
  }
  /* Collada (.dae): guarda cores e a unidade (metro); é o que o SketchUp importa */
  function escreverDAE(grupos, cabecalho, credito) {
    function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
    var ef = "", mt = "", ge = "", nos = "", feitos = {};
    grupos.forEach(function (g) {
      if (!g.malha.f.length) return;
      var id = g.id || g.camada, mat = g.camada, m = g.malha, c = g.cor || [0.8, 0.8, 0.8];
      if (!feitos[mat]) { feitos[mat] = 1;
      ef += '<effect id="e_' + mat + '"><profile_COMMON><technique sid="common"><lambert><diffuse><color>' + c.join(" ") + ' 1</color></diffuse></lambert></technique></profile_COMMON></effect>';
      mt += '<material id="m_' + mat + '" name="' + mat + '"><instance_effect url="#e_' + mat + '"/></material>';
      }
      var pos = [], tri = [];
      m.v.forEach(function (p) { pos.push(p[0].toFixed(3), p[1].toFixed(3), p[2].toFixed(3)); });
      m.f.forEach(function (f) { for (var k = 1; k + 1 < f.length; k++) tri.push(f[0], f[k], f[k + 1]); });
      var nv = g.suave ? normaisSuaves(m) : null, norm = "";
      if (nv) {
        var na = []; nv.forEach(function (n) { na.push(n[0].toFixed(3), n[1].toFixed(3), n[2].toFixed(3)); });
        norm = '<source id="g_' + id + '-nor"><float_array id="g_' + id + '-nor-a" count="' + na.length + '">' + na.join(" ") + '</float_array><technique_common><accessor source="#g_' + id + '-nor-a" count="' + nv.length + '" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>';
      }
      ge += '<geometry id="g_' + id + '" name="' + esc(g.nome) + '"><mesh><source id="g_' + id + '-pos"><float_array id="g_' + id + '-pos-a" count="' + pos.length + '">' + pos.join(" ") + '</float_array><technique_common><accessor source="#g_' + id + '-pos-a" count="' + m.v.length + '" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>' + norm +
        '<vertices id="g_' + id + '-v"><input semantic="POSITION" source="#g_' + id + '-pos"/></vertices><triangles material="mat" count="' + (tri.length / 3) + '"><input semantic="VERTEX" source="#g_' + id + '-v" offset="0"/>' +
        (nv ? '<input semantic="NORMAL" source="#g_' + id + '-nor" offset="0"/>' : "") + '<p>' + tri.join(" ") + '</p></triangles></mesh></geometry>';
      nos += '<node id="n_' + id + '" name="' + esc(g.nome) + '"><instance_geometry url="#g_' + id + '"><bind_material><technique_common><instance_material symbol="mat" target="#m_' + mat + '"/></technique_common></bind_material></instance_geometry></node>';
    });
    return '<?xml version="1.0" encoding="UTF-8"?>\n<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">\n<asset><contributor><authoring_tool>Gabarito (gabaritoarq.com.br)</authoring_tool><comments>' +
      esc(cabecalho.join(" | ")) + '</comments>' + (credito ? '<copyright>' + esc(credito) + '</copyright>' : "") + '</contributor><unit name="meter" meter="1"/><up_axis>Z_UP</up_axis></asset>\n<library_effects>' + ef + '</library_effects>\n<library_materials>' + mt +
      '</library_materials>\n<library_geometries>' + ge + '</library_geometries>\n<library_visual_scenes><visual_scene id="cena">' + nos + '</visual_scene></library_visual_scenes>\n<scene><instance_visual_scene url="#cena"/></scene>\n</COLLADA>\n';
  }

  /* ---------- terreno: quadrados de 1 km com a altitude em grade (scripts/gerar_terreno.py) ---------- */
  // bytes já descompactados: diferenças int16 em decímetros, linha a linha de sul para norte
  function decodificarTerreno(bytes) {
    var v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = bytes.byteLength >> 1;
    var out = new Int16Array(n), soma = 0;
    for (var i = 0; i < n; i++) { soma = (soma + v.getInt16(2 * i, true)) << 16 >> 16; out[i] = soma; }
    return out;
  }
  // quadrados: {"E_N": Int16Array ou null}. Devolve a função altitude(E, N) em metros, ou null sem dado
  function amostrador(quadrados, meta) {
    var P = meta.passo, L = meta.lado, px = meta.px;
    function no(i, j) {                                     // nó (i, j) da grade global
      var porq = L / P, e = Math.floor(i / porq), n = Math.floor(j / porq), q = quadrados[e + "_" + n];
      if (!q) return null;
      var v = q[(j - n * porq) * px + (i - e * porq)];
      return v === meta.vazio ? null : v / 10;
    }
    return function (E, N) {
      var x = E / P, y = N / P, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
      var c = [no(i, j), no(i + 1, j), no(i, j + 1), no(i + 1, j + 1)];
      var peso = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy], s = 0, w = 0;
      for (var k = 0; k < 4; k++) if (c[k] !== null) { s += c[k] * (peso[k] + 1e-9); w += peso[k] + 1e-9; }
      return w ? s / w : null;
    };
  }
  /* ---------- terreno de 1 m: monta a grade no navegador a partir das curvas de nível (scripts/gerar_curvas.py) ---------- */
  // bytes já descompactados de um quadrado de 1 km: devolve [{z, pts:[[E, N], ...]}] em metros UTM
  function decodificarCurvas(bytes, e, n, lado) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), nl = dv.getInt32(0, true);
    var oc = 4, on = oc + 2 * nl, tot = 0, i, j;
    for (i = 0; i < nl; i++) tot += dv.getUint16(on + 2 * i, true);
    var ox = on + 2 * nl, oy = ox + 2 * tot, k = 0, out = [];
    for (i = 0; i < nl; i++) {
      var m = dv.getUint16(on + 2 * i, true), x = 0, y = 0, pts = [];
      for (j = 0; j < m; j++, k++) {
        x += dv.getInt16(ox + 2 * k, true); y += dv.getInt16(oy + 2 * k, true);
        x = x << 16 >> 16; y = y << 16 >> 16;
        pts.push([e * lado + x / 10, n * lado + y / 10]);
      }
      out.push({ z: dv.getInt16(oc + 2 * i, true) / 10, pts: pts });
    }
    return out;
  }
  // linhas: curvas dos quadrados vizinhos; D: Delaunator. Devolve altitude(E, N) em grade de 'passo' m (bilinear), null sem dado
  function amostradorCurvas(linhas, cu, raio, passo, D) {
    var R = raio + 3 * passo + 10, M = 150, i, j;
    var bx0 = cu[0] - R - M, bx1 = cu[0] + R + M, by0 = cu[1] - R - M, by1 = cu[1] + R + M;
    var xs = [], ys = [], zs = [], vistos = {};
    function add(x, y, z) {
      if (x < bx0 || x > bx1 || y < by0 || y > by1) return;
      var k = Math.round(x * 10) + "_" + Math.round(y * 10);
      if (vistos[k]) return; vistos[k] = 1; xs.push(x - cu[0]); ys.push(y - cu[1]); zs.push(z);
    }
    linhas.forEach(function (l) {
      var p = l.pts;
      for (i = 0; i + 1 < p.length; i++) {
        var a = p[i], b = p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
        for (j = 0; j < n; j++) add(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, l.z);
      }
      if (p.length) add(p[p.length - 1][0], p[p.length - 1][1], l.z);
    });
    var N = zs.length;
    if (N < 3) return function () { return null; };
    var co = new Float64Array(2 * N);
    for (i = 0; i < N; i++) { co[2 * i] = xs[i]; co[2 * i + 1] = ys[i]; }
    var tri = new D(co).triangles;
    var gi0 = Math.floor((cu[0] - R) / passo), gi1 = Math.ceil((cu[0] + R) / passo), gj0 = Math.floor((cu[1] - R) / passo), gj1 = Math.ceil((cu[1] + R) / passo);
    var W = gi1 - gi0 + 1, H = gj1 - gj0 + 1, grade = new Float32Array(W * H).fill(NaN);
    for (var t = 0; t < tri.length; t += 3) {
      var A = tri[t], B = tri[t + 1], C = tri[t + 2];
      var ax = xs[A], ay = ys[A], bx = xs[B], by = ys[B], cx_ = xs[C], cy_ = ys[C];
      if (Math.max(Math.hypot(bx - ax, by - ay), Math.hypot(cx_ - bx, cy_ - by), Math.hypot(ax - cx_, ay - cy_)) > 150) continue;   // buraco: sem dado
      var den = (by - cy_) * (ax - cx_) + (cx_ - bx) * (ay - cy_);
      if (Math.abs(den) < 1e-12) continue;
      var i0 = Math.max(gi0, Math.ceil((Math.min(ax, bx, cx_) + cu[0]) / passo)), i1 = Math.min(gi1, Math.floor((Math.max(ax, bx, cx_) + cu[0]) / passo));
      var j0 = Math.max(gj0, Math.ceil((Math.min(ay, by, cy_) + cu[1]) / passo)), j1 = Math.min(gj1, Math.floor((Math.max(ay, by, cy_) + cu[1]) / passo));
      for (j = j0; j <= j1; j++) for (i = i0; i <= i1; i++) {
        var px = i * passo - cu[0], py = j * passo - cu[1];
        var l1 = ((by - cy_) * (px - cx_) + (cx_ - bx) * (py - cy_)) / den, l2 = ((cy_ - ay) * (px - cx_) + (ax - cx_) * (py - cy_)) / den, l3 = 1 - l1 - l2;
        if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
        grade[(j - gj0) * W + (i - gi0)] = l1 * zs[A] + l2 * zs[B] + l3 * zs[C];
      }
    }
    function no(i, j) {
      if (i < gi0 || i > gi1 || j < gj0 || j > gj1) return null;
      var v = grade[(j - gj0) * W + (i - gi0)];
      return v !== v ? null : v;
    }
    return function (E, N_) {
      var x = E / passo, y = N_ / passo, i2 = Math.floor(x), j2 = Math.floor(y), fx = x - i2, fy = y - j2;
      var c = [no(i2, j2), no(i2 + 1, j2), no(i2, j2 + 1), no(i2 + 1, j2 + 1)];
      var peso = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy], s = 0, w = 0;
      for (var k = 0; k < 4; k++) if (c[k] !== null) { s += c[k] * (peso[k] + 1e-9); w += peso[k] + 1e-9; }
      return w ? s / w : null;
    };
  }
  // grade do círculo pedido (nós alinhados ao UTM), duas faces triangulares por célula
  function malhaTerreno(alt, cu, raio, passo, origem, z0, forma, giro) {
    var alcance = giro && forma === "quadrado" ? raio * 1.42 : raio;
    var m = new Malha(), ids = {}, nos = {};
    var borda = contorno(forma, [cu[0] - origem[0], cu[1] - origem[1]], raio, giro);
    function no(i, j) {
      var chave = i + "_" + j;
      if (chave in nos) return nos[chave];
      var E = i * passo, N = j * passo, longe = Math.max(Math.abs(E - cu[0]), Math.abs(N - cu[1])) > alcance + 2 * passo, z = longe ? null : alt(E, N);
      return (nos[chave] = z === null ? null : [E - origem[0], N - origem[1], z - z0]);
    }
    var i0 = Math.floor((cu[0] - alcance) / passo), i1 = Math.ceil((cu[0] + alcance) / passo);
    var j0 = Math.floor((cu[1] - alcance) / passo), j1 = Math.ceil((cu[1] + alcance) / passo);
    for (var i = i0; i < i1; i++) for (var j = j0; j < j1; j++) {
      var a = no(i, j), b = no(i + 1, j), c = no(i + 1, j + 1), d = no(i, j + 1);
      if (!a || !b || !c || !d) continue;
      [[a, b, c, false, true], [a, c, d, true, false]].forEach(function (t) {   // a diagonal a-c não aparece como aresta
        var tri = [t[0], t[1], t[2]];
        if (tri.every(function (p) { return dentroDaBorda(p[0] + origem[0], p[1] + origem[1], forma, cu, raio, giro); })) return m.leque(tri, ids, t[3], t[4]);
        var r = recortar(tri, borda); if (r.length >= 3) m.leque(r, ids, false, false);
      });
    }
    return m;
  }
  // altitude exatamente sobre os triângulos da malha (a mesma divisão de malhaTerreno), para as ruas assentarem sem folga
  function alturaNaMalha(alt, passo) {
    return function (E, N) {
      var x = E / passo, y = N / passo, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
      var za = alt(i * passo, j * passo), zb = alt((i + 1) * passo, j * passo), zc = alt((i + 1) * passo, (j + 1) * passo), zd = alt(i * passo, (j + 1) * passo);
      if (za === null || zb === null || zc === null || zd === null) return alt(E, N);
      return fx >= fy ? za + (zb - za) * fx + (zc - zb) * fy : za + (zc - zd) * fx + (zd - za) * fy;
    };
  }

  // faixas finas em volta da fachada, 5 cm para fora, uma em cada divisão de pavimento (altura / nº aproximado de pavimentos)
  function divisoes(malha, anel, base, h, pav) {
    var r = limpar(anel);
    if (r.length < 3 || pav < 2) return;
    if (areaAssinada(r) < 0) r = r.slice().reverse();
    r.forEach(function (a, i) {
      var b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = dy / l * 0.05, ny = -dx / l * 0.05;
      for (var k = 1; k < pav; k++) {
        var z = base + k * h / pav;
        malha.f.push([malha.ponto(a[0] + nx, a[1] + ny, z - 0.06), malha.ponto(b[0] + nx, b[1] + ny, z - 0.06), malha.ponto(b[0] + nx, b[1] + ny, z + 0.06), malha.ponto(a[0] + nx, a[1] + ny, z + 0.06)]);
      }
    });
  }

  /* ---------- montagem do entorno ---------- */
  // pedaços: lista de {id, props, aneis(lon/lat)}; lote: GeoJSON do lote; opcoes: raio, lotePlaca, predios, origem
  function montar(pedacos, lote, cod, centro, op) {
    var cu = utm(centro[0], centro[1]);
    var ox = op.utmReal ? 0 : Math.round(cu[0]), oy = op.utmReal ? 0 : Math.round(cu[1]);
    function proj(p) { var u = utm(p[0], p[1]); return [u[0] - ox, u[1] - oy]; }
    /* com terreno, tudo assenta nele. "Perto de zero" também zera a altura na cota do lote; UTM real mantém a altitude */
    var alt = op.alt || null, cota = alt ? alt(cu[0], cu[1]) : null;
    if (cota === null) alt = null;
    var z0 = alt && !op.utmReal ? Math.round(cota * 10) / 10 : 0;
    function chao(x, y) { var z = alt(x + ox, y + oy); return (z === null ? cota : z) - z0; }
    var gl = { nome: "lote", camada: "LOTE", malha: new Malha(), cor: [0.88, 0.64, 0.35], aci: 40 };
    var predios = [], forma = op.forma || "circulo";
    var vistos = {}, n = { lote: 0, entorno: 0, semAltura: 0 };
    var linhas = op.detalhes ? new Malha() : null;          // divisões de pavimento: só com op.detalhes (desligado por padrão)
    if (op.lotePlaca) {
      var g = lote.geometry, aneis = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (q) { return q[0]; });
      aneis.forEach(function (a) { gl.malha.placa(a.map(proj), alt ? function (x, y) { return chao(x, y) + 0.2; } : 0.05); });
    }
    if (op.predios) {
      pedacos.forEach(function (f) {
        f.aneis.forEach(function (a, k) {
          // anel de furo (sentido oposto ao do primeiro) é ignorado: pátio interno sai preenchido
          var ref = f.aneis[0];
          if (k > 0 && areaAssinada(a) * areaAssinada(ref) < 0) return;
          var m = a.map(proj), mx = 0, my = 0;
          m.forEach(function (q) { mx += q[0] / m.length; my += q[1] / m.length; });
          // entra o prédio cujo MEIO cai dentro da borda: os de fora deixavam blocos flutuando além do terreno
          if (!dentroDaBorda(mx + ox, my + oy, forma, cu, op.raio, op.giro)) return;
          var chave = (f.id || 0) + ":" + m.length + ":" + m[0][0].toFixed(1) + ":" + m[0][1].toFixed(1);
          if (vistos[chave]) return;
          vistos[chave] = true;
          var h = f.props.h > 0 ? f.props.h : 6;
          if (f.props.f === 3) n.semAltura++;
          var pe = 0, alto = h;
          if (alt) {                                        // pé no ponto mais baixo, telhado pela média do chão
            var zs = m.map(function (q) { return chao(q[0], q[1]); });
            pe = Math.min.apply(null, zs);
            alto = zs.reduce(function (s, z) { return s + z; }, 0) / zs.length + h - pe;
          }
          var doLote = f.id === cod, num = ("00" + (predios.length + 1)).slice(-4), m2 = Math.round(Math.abs(areaAssinada(m)));
          var metros = Math.round(h * 10) / 10, pav = Math.max(1, Math.round(h / 3)), fonte = f.props.f || 0;
          var g1 = { nome: (doLote ? "Prédio do lote " : "Prédio ") + num + " · " + String(metros).replace(".", ",") + " m · aprox. " + pav + " pav. · " + FONTE_ALTURA[fonte] + " · " + m2 + " m² em planta",
            curto: (doLote ? "LOTE_" : "P_") + num + "_" + String(metros).replace(".", "-") + "m_" + pav + "pav_" + FONTE_CURTA[fonte], id: "predio_" + num,
            camada: doLote ? "PREDIO_DO_LOTE" : "PREDIOS_ENTORNO", h: h, malha: new Malha(), cor: doLote ? [0.69, 0.25, 0.17] : [0.79, 0.77, 0.74], aci: doLote ? 12 : 252, bloco: true };
          g1.malha.prisma(m, alto, pe); predios.push(g1);
          if (linhas && fonte !== 3) divisoes(linhas, m, pe + alto - h, h, pav);   // prédio sem dado de altura não ganha pavimentos
          if (doLote) n.lote++; else n.entorno++;
        });
      });
    }
    var grupos = [gl].concat(predios);
    if (linhas && linhas.f.length) grupos.push({ nome: "divisões de pavimento (aprox., a partir da altura)", camada: "PAVIMENTOS", malha: linhas, cor: [0.45, 0.43, 0.41], aci: 8 });
    var passoT = op.passo || 5;
    if (alt) grupos.push({ nome: "terreno", camada: "TERRENO", malha: malhaTerreno(alt, cu, op.raio, passoT, [ox, oy], z0, forma, op.giro), cor: [0.91, 0.88, 0.83], aci: 254, suave: true });
    if (op.ruas && op.ruas.length) {
      var gr = { nome: "ruas", camada: "RUAS", malha: new Malha(), cor: [0.07, 0.07, 0.07], aci: 250, suave: true };
      var cl = [cu[0] - ox, cu[1] - oy], borda = contorno(forma, cl, op.raio, op.giro), alturas = {}, idsR = {};
      var terr = alt ? { passo: passoT, origem: [ox, oy], z: function (i, j) { var k = i + "_" + j; if (!(k in alturas)) { var z = alt(i * passoT, j * passoT); alturas[k] = z === null ? null : z - z0; } return alturas[k]; } } : null;
      op.ruas.forEach(function (r) {
        var l = r.linha.map(proj);
        if (l.length > 1 && l.some(function (p) { return Math.hypot(p[0] - cl[0], p[1] - cl[1]) < op.raio * 1.5 + 60; })) gr.malha.fita(l, r.l, terr, borda, idsR);
      });
      grupos.push(gr); n.ruas = op.ruas.length;
    }
    /* a marca vai no NOME do primeiro objeto com faces (normalmente o lote): é o que sobrevive à importação no SketchUp. Sem geometria nova */
    var marcado = grupos.filter(function (g) { return g.malha.f.length; })[0];
    if (marcado) {
      var ehLote = marcado.camada === "LOTE";
      marcado.nome += " · Gabarito (gabaritoarq.com.br)";
      marcado.curto = ehLote ? "LOTE_GABARITOARQ_COM_BR" : "GABARITOARQ_COM_BR_" + (marcado.id || marcado.camada);   // sem ponto: nome de bloco do DXF R12
      marcado.bloco = true;
    }
    return { centro: [cu[0] - ox, cu[1] - oy], grupos: grupos, origem: [ox, oy], contagem: n, cota: cota, z0: z0 };
  }

  var nucleo = { contorno: contorno, recortar: recortar, utm: utm, tileDe: tileDe, decodificarPedaco: decodificarPedaco, triangular: triangular, Malha: Malha, montar: montar, decodificarTerreno: decodificarTerreno, amostrador: amostrador, decodificarCurvas: decodificarCurvas, amostradorCurvas: amostradorCurvas, malhaTerreno: malhaTerreno, escreverOBJ: escreverOBJ, escreverDXF: escreverDXF, escreverDAE: escreverDAE, alturaNaMalha: alturaNaMalha, areaAssinada: areaAssinada };
  if (typeof module !== "undefined" && module.exports) { module.exports = nucleo; return; }
  window.GabaritoExportar = { nucleo: nucleo, abrir: abrir };
  var MEU_JS = document.currentScript ? document.currentScript.src : "";

  /* ---------- interface ---------- */
  function tamanho(b) { return b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + " KB" : (b / 1048576).toFixed(1).replace(".", ",") + " MB"; }

  function abrir(ctx) {
    var map = ctx.map, el = ctx.el, lote = ctx.lote, cod = ctx.cod, meta = ctx.meta, base = ctx.base;
    var cx = ctx.centro[0], cy = ctx.centro[1];
    var dxf = document.getElementById("baixar-dxf-mapa");
    if (document.getElementById("baixar-3d-mapa")) return;
    var estado = { forma: "circulo", raio: 300, lote: true, predios: true, terreno: false, ruas: true, passo: 5, formato: "dae", utmReal: false, aberto: false };
    var pctSem = meta && meta.por_fonte && meta.predios ? Math.round(100 * (meta.por_fonte["3"] || 0) / meta.predios) : 0;
    var RAIO_MAX = 500, CANTO = 1.42;   // o canto do quadrado fica a raio x 1,42 do lote

    var botao = document.createElement("button");
    botao.type = "button"; botao.id = "baixar-3d-mapa"; botao.className = "mapa-dxf mapa-exportar" + (dxf ? "" : " mapa-exportar-so");
    botao.setAttribute("aria-haspopup", "dialog");
    botao.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zm0 9l8-4.5M12 12v9M12 12L4 7.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg> Baixar entorno 3D';
    el.appendChild(botao);
    el.classList.add("com-exportar");   // o botão de tela cheia sobe para dar lugar a este (style.css), com ou sem a vista 3D

    /* popup centralizado, como o aviso de carregamento; vai no body para nunca ficar por baixo da ficha */
    var fundo = document.createElement("div");
    fundo.className = "exportar-fundo"; fundo.hidden = true;
    fundo.innerHTML =
      '<div class="exportar-painel exportar-largo" id="painel-3d" role="dialog" aria-modal="true" aria-label="Baixar entorno 3D">' +
      '<div class="exportar-topo"><strong>Baixar entorno 3D</strong><button type="button" class="exportar-fechar" aria-label="Fechar">×</button></div>' +
      '<div class="exportar-grade"><div>' +
      '<fieldset><legend>O que baixar</legend>' +
      '<label class="exportar-chave"><input type="checkbox" data-k="lote" checked><span>Lote (contorno)</span></label>' +
      '<label class="exportar-chave"><input type="checkbox" data-k="predios" checked><span>Prédios do entorno</span></label>' +
      '<label class="exportar-chave"><input type="checkbox" data-k="ruas" checked><span>Ruas (faixas pretas sobre o terreno)</span></label>' +
      '<label class="exportar-chave exportar-off" data-terreno><input type="checkbox" data-k="terreno" disabled><span>Terreno (malha 3D) <em hidden>indisponível aqui</em></span></label>' +
      '<div class="exportar-sub exportar-off" data-sub-terreno><span>Detalhe do terreno</span><div class="exportar-seg" data-g="passo"><button type="button" data-v="1" disabled data-um>1 m (só 150 m)</button><button type="button" data-v="5" class="on" disabled>5 m</button><button type="button" data-v="10" disabled>10 m (mais leve)</button></div></div></fieldset>' +
      '<p class="exportar-aviso">' + (pctSem ? pctSem + '% dos prédios da cidade não têm altura medida e saem com 2 andares. ' : '') +
      'Os prédios são blocos, sem telhado nem detalhe. O volume construível continua no botão do DXF.</p>' +
      '</div><div>' +
      '<fieldset><legend>Raio em volta do lote</legend><div class="exportar-seg" data-g="raio">' +
      '<button type="button" data-v="150">150 m</button><button type="button" data-v="300" class="on">300 m</button><button type="button" data-v="500">500 m</button></div></fieldset>' +
      '<fieldset><legend>Borda do recorte</legend><div class="exportar-seg" data-g="forma"><button type="button" data-v="circulo" class="on">Círculo</button><button type="button" data-v="quadrado">Quadrado</button></div></fieldset>' +
      '<fieldset><legend>Formato <button type="button" class="exportar-ajuda">Qual escolher?</button></legend><div class="exportar-seg" data-g="formato">' +
      '<button type="button" data-v="dae" class="on">DAE (SketchUp)</button><button type="button" data-v="dxf">DXF 3D (CAD)</button><button type="button" data-v="obj">OBJ</button></div></fieldset>' +
      '<fieldset><legend>Coordenadas <button type="button" class="exportar-ajuda exportar-ajuda-coord">Qual escolher?</button></legend><div class="exportar-seg" data-g="coord">' +
      '<button type="button" data-v="local" class="on">Perto de zero</button><button type="button" data-v="utm">UTM real</button></div></fieldset>' +
      '<p class="exportar-nota" data-nota></p>' +
      '</div></div>' +
      // os créditos ficam fora do rodapé: o rodapé fica preso no pé da janela (botão Baixar sempre à vista) e precisa ser curto
      '<p class="exportar-cred">Prédios: Overture Maps e OpenStreetMap; altura: Prefeitura de Belo Horizonte (BHMap, 2015). Terreno: curvas de nível da Prefeitura de Belo Horizonte / Prodabel (2015), CC BY. Ruas: OpenStreetMap (ODbL), largura estimada pela classe da via.</p>' +
      '<div class="exportar-rodape">' +
      '<p class="exportar-tam" data-tam aria-live="polite">Calculando o tamanho…</p>' +
      '<button type="button" class="exportar-baixar">Baixar</button><p class="exportar-erro" role="alert" hidden></p></div></div>' +
      '<div class="exportar-painel exportar-formatos" id="painel-formatos" role="dialog" aria-modal="true" aria-label="Qual formato escolher" hidden>' +
      '<div class="exportar-topo"><strong>Qual formato é melhor para você?</strong><button type="button" class="exportar-fechar" data-fecha-ajuda aria-label="Voltar">×</button></div>' +
      '<div class="exportar-tabela-caixa"><table class="exportar-tabela"><thead><tr><th></th><th>DAE</th><th>DXF 3D</th><th>OBJ</th></tr></thead><tbody>' +
      '<tr><th>Abre no SketchUp Pro</th><td>Sim (Arquivo &gt; Importar)</td><td>Sim</td><td>Não direto: o OBJ nem aparece na lista de importação (só com extensão)</td></tr>' +
      '<tr><th>Cores</th><td>Sim: o prédio do lote em vermelho, o entorno em cinza, as ruas em preto</td><td>Sim, por camada</td><td>Não guarda</td></tr>' +
      '<tr><th>Camadas</th><td>Cada prédio é um componente separado; o nome diz altura, pavimentos aproximados e de onde veio o dado</td><td>LOTE, PREDIO_<wbr>DO_<wbr>LOTE, PREDIOS_<wbr>ENTORNO, TERRENO e RUAS; cada prédio é um bloco separado</td><td>Um grupo por prédio, com altura e fonte no nome</td></tr>' +
      '<tr><th>Bom para</th><td>SketchUp e Rhino</td><td>AutoCAD, ArchiCAD, Revit, Rhino e CAD em geral</td><td>Blender (a versão 5 não abre mais DAE), Rhino e Revit</td></tr>' +
      '<tr><th>Terreno liso</th><td>Traz a informação de superfície lisa; no SketchUp, selecione o terreno e use "Suavizar arestas"</td><td>As diagonais da malha vão marcadas como ocultas; depende do programa respeitar</td><td>Traz a informação de superfície lisa (Blender: "Shade Smooth")</td></tr>' +
      '<tr><th>Alinha com o DXF do lote</th><td>Sim, se escolher "UTM real"</td><td>Sim, se escolher "UTM real"</td><td>Sim, se escolher "UTM real"</td></tr>' +
      '<tr><th>Tamanho</th><td>O menor</td><td>O maior: 3 a 5 vezes o DAE</td><td>Cerca de um terço maior que o DAE</td></tr>' +
      '</tbody></table></div>' +
      '<p class="exportar-aviso">Regra prática: vai para o SketchUp? Use DAE e, na janela de importação, confira se a unidade é Metros. Vai para CAD ou quer separar por camadas? Use DXF. Vai para o Blender? Use OBJ. Não testei os arquivos em todos os programas; a compatibilidade depende da versão.</p>' +
      '<button type="button" class="exportar-baixar" data-fecha-ajuda>Entendi</button></div>' +
      '<div class="exportar-painel exportar-formatos" id="painel-coord" role="dialog" aria-modal="true" aria-label="Qual coordenada escolher" hidden>' +
      '<div class="exportar-topo"><strong>Qual coordenada é melhor para você?</strong><button type="button" class="exportar-fechar" data-fecha-ajuda aria-label="Voltar">×</button></div>' +
      '<div class="exportar-tabela-caixa"><table class="exportar-tabela"><thead><tr><th></th><th>Perto de zero</th><th>UTM real</th></tr></thead><tbody>' +
      '<tr><th>Onde fica a origem</th><td>No centro do lote</td><td>Na posição verdadeira (UTM SIRGAS 2000, zona 23S)</td></tr>' +
      '<tr><th>Alinha com o DXF do lote</th><td>Não</td><td>Sim: os dois arquivos se encaixam sem mover nada</td></tr>' +
      '<tr><th>Alinha com levantamento topográfico</th><td>Não</td><td>Sim, se ele também estiver em UTM</td></tr>' +
      '<tr><th>Números</th><td>Pequenos: todo programa trabalha bem</td><td>Muito grandes (centenas de milhares e milhões): alguns programas, como o SketchUp, trabalham mal</td></tr>' +
      '<tr><th>Bom para</th><td>Modelar e fazer maquete só com o entorno</td><td>Juntar com o DXF do lote ou com plantas da Prefeitura</td></tr>' +
      '</tbody></table></div>' +
      '<p class="exportar-aviso">Regra prática: vai só modelar em cima do volume? Use "Perto de zero". Vai sobrepor ao DXF do lote ou a um levantamento? Use "UTM real".</p>' +
      '<button type="button" class="exportar-baixar" data-fecha-ajuda>Entendi</button></div>';
    document.body.appendChild(fundo);

    var painel = fundo.querySelector("#painel-3d"), ajuda = fundo.querySelector("#painel-formatos"), ajudaCoord = fundo.querySelector("#painel-coord");
    var notaEl = painel.querySelector("[data-nota]"), erroEl = painel.querySelector(".exportar-erro"), baixar = painel.querySelector(".exportar-baixar"), tamEl = painel.querySelector("[data-tam]");
    function nota() {
      notaEl.textContent = estado.utmReal
        ? "UTM real: coincide com o DXF do lote. Alguns programas (SketchUp) trabalham mal com números tão grandes."
        : "Origem no centro do lote. Para alinhar com o DXF do lote, use UTM real.";
    }
    nota();

    /* círculo do que será exportado, desenhado no mapa enquanto o popup está aberto */
    function circulo() {
      var kx = 111320 * Math.cos(cy * Math.PI / 180), ky = 110540, pts = [];
      var c = contorno(estado.forma, [0, 0], estado.raio, window.GabaritoGiro);
      c.concat([c[0]]).forEach(function (p) { pts.push([cx + p[0] / kx, cy + p[1] / ky]); });
      return { type: "Feature", geometry: { type: "LineString", coordinates: pts } };
    }
    function mostrarRaio(on) {
      try {
        if (!on) { if (map.getLayer("exportar-raio")) map.setPaintProperty("exportar-raio", "line-opacity", 0); return; }
        if (!map.getSource("exportar-raio")) {
          map.addSource("exportar-raio", { type: "geojson", data: circulo() });
          map.addLayer({ id: "exportar-raio", type: "line", source: "exportar-raio",
            paint: { "line-color": "#B0402C", "line-width": 2, "line-dasharray": [2, 2], "line-opacity": 0, "line-opacity-transition": { duration: 300 } } });
        } else map.getSource("exportar-raio").setData(circulo());
        map.setPaintProperty("exportar-raio", "line-opacity", 0.9);
      } catch (e) { /* o círculo é só um auxílio */ }
    }

    /* pedaços que cobrem o raio máximo: baixados uma vez ao abrir (vêm do cache do navegador quando o mapa já os usou) */
    var carga = null;
    function carregar() {
      if (carga) return carga;
      var kx = 111320 * Math.cos(cy * Math.PI / 180), ky = 110540, z = meta.zoom;
      var a = tileDe(cx - RAIO_MAX * CANTO / kx, cy + RAIO_MAX * CANTO / ky, z), b = tileDe(cx + RAIO_MAX * CANTO / kx, cy - RAIO_MAX * CANTO / ky, z), pedidos = [];
      for (var x = a[0]; x <= b[0]; x++) for (var y = a[1]; y <= b[1]; y++) {
        (function (x, y) {
          pedidos.push(fetch(base + "/" + z + "/" + x + "/" + y + ".pbf?v=" + encodeURIComponent(meta.versao || "1"))
            .then(function (r) { return r.ok ? r.arrayBuffer() : (r.status === 404 ? null : Promise.reject(new Error("pedaço " + r.status))); })
            .then(function (buf) { return buf ? decodificarPedaco(new Uint8Array(buf), z, x, y) : []; }));
        })(x, y);
      }
      carga = Promise.all(pedidos).then(function (l) { return [].concat.apply([], l); });
      carga.catch(function () { carga = null; });
      return carga;
    }

    /* ruas: eixos das vias do OpenStreetMap (tiles do OpenFreeMap, o mesmo do mapa); largura estimada pela classe da via */
    var LARG = { motorway: 14, trunk: 12, primary: 10, secondary: 9, tertiary: 8, minor: 6.5, service: 5, pedestrian: 4 };
    var cargaR = null;
    function ruasCarregar() {
      if (cargaR) return cargaR;
      cargaR = fetch("https://tiles.openfreemap.org/planet").then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("tilejson " + r.status)); }).then(function (tj) {
        var modelo = tj.tiles && tj.tiles[0], z = 14;
        if (!modelo) throw new Error("sem tiles");
        var kx = 111320 * Math.cos(cy * Math.PI / 180), ky = 110540;
        var a = tileDe(cx - (RAIO_MAX * CANTO + 40) / kx, cy + (RAIO_MAX * CANTO + 40) / ky, z), b = tileDe(cx + (RAIO_MAX * CANTO + 40) / kx, cy - (RAIO_MAX * CANTO + 40) / ky, z), pedidos = [];
        for (var x = a[0]; x <= b[0]; x++) for (var y = a[1]; y <= b[1]; y++) (function (x, y) {
          pedidos.push(fetch(modelo.replace("{z}", z).replace("{x}", x).replace("{y}", y)).then(function (r) { return r.ok ? r.arrayBuffer() : null; })
            .then(function (buf) { return buf ? decodificarPedaco(new Uint8Array(buf), z, x, y, { tipo: 2, camada: "transportation" }) : []; }));
        })(x, y);
        return Promise.all(pedidos);
      }).then(function (l) {
        var out = [];
        [].concat.apply([], l).forEach(function (f) {
          var w = LARG[f.props["class"]]; if (!w || f.props.brunnel === "tunnel") return;
          f.aneis.forEach(function (linha) { out.push({ linha: linha, l: w }); });
        });
        return out;
      }).catch(function () { return null; });                 // sem ruas: o arquivo sai sem elas e o aviso diz isso
      return cargaR;
    }

    /* terreno: liga a chave só se o servidor tiver os dados */
    var metaT = null, cargaT = {};
    var chaveT = painel.querySelector("[data-terreno]"), subT = painel.querySelector("[data-sub-terreno]"), caixaT = chaveT.querySelector("input");
    function subLigado() {
      var on = estado.terreno;
      subT.classList.toggle("exportar-off", !on);
      subT.querySelectorAll("button").forEach(function (b) { b.disabled = !on || (b === botUm && !metaC); });
    }
    var promT = fetch("/terreno/meta.json").then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (m) {
      metaT = m; caixaT.disabled = false; caixaT.checked = true; estado.terreno = true;
      chaveT.classList.remove("exportar-off"); subLigado();
      if (estado.aberto) estimar();
    }).catch(function () { chaveT.querySelector("em").hidden = false; });
    /* terreno de 1 m: curvas de nível compactas + Delaunator (carregado só quando precisa) */
    var metaC = null, cargaC = {}, scriptD = null;
    var botUm = painel.querySelector("[data-um]");
    fetch("/curvas/meta.json").then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (m) { metaC = m; subLigado(); }).catch(function () { botUm.hidden = true; });
    function carregarD() {
      if (window.Delaunator) return Promise.resolve(window.Delaunator);
      if (!scriptD) scriptD = new Promise(function (ok, erro) {
        var sc = document.createElement("script"); sc.src = "/static/vendor/delaunator.min.js";
        sc.onload = function () { window.Delaunator ? ok(window.Delaunator) : erro(new Error("Delaunator")); }; sc.onerror = function () { scriptD = null; erro(new Error("Delaunator")); };
        document.head.appendChild(sc);
      });
      return scriptD;
    }
    function terreno1m() {
      var cu = utm(cx, cy), L = metaC.lado, folga = 150 * CANTO + 160, pedidos = [];
      for (var x = Math.floor((cu[0] - folga) / L); x <= Math.floor((cu[0] + folga) / L); x++)
        for (var y = Math.floor((cu[1] - folga) / L); y <= Math.floor((cu[1] + folga) / L); y++) (function (e, n) {
          var k = e + "_" + n;
          if (!cargaC[k]) {
            cargaC[k] = fetch("/curvas/" + k + ".bin?v=" + encodeURIComponent(metaC.versao))
              .then(function (r) { return r.ok ? r.arrayBuffer().then(function (b) { return decodificarCurvas(new Uint8Array(b), e, n, L); }) : (r.status === 404 ? [] : Promise.reject(new Error("curvas " + r.status))); });
            cargaC[k].catch(function () { delete cargaC[k]; });
          }
          pedidos.push(cargaC[k]);
        })(x, y);
      return Promise.all([carregarD(), Promise.all(pedidos)]).then(function (r) {
        return amostradorCurvas([].concat.apply([], r[1]), cu, estado.raio * CANTO, 1, r[0]);
      });
    }
    // altitude ao redor do lote (os quadrados que cobrem o raio máximo)
    function terreno(passo) {
      if ((passo || estado.passo) === 1) return terreno1m();
      return terrenoDados().then(function (d) { return amostrador(d.q, d.meta); });
    }
    function terrenoDados() {          // os quadrados do terreno ainda como dados (o processo paralelo do estudo não recebe funções)
      var cu = utm(cx, cy), L = metaT.lado, folga = RAIO_MAX * CANTO + 100, pedidos = [];
      for (var x = Math.floor((cu[0] - folga) / L); x <= Math.floor((cu[0] + folga) / L); x++)
        for (var y = Math.floor((cu[1] - folga) / L); y <= Math.floor((cu[1] + folga) / L); y++) (function (k) {
          if (!cargaT[k]) {
            cargaT[k] = fetch("/terreno/" + k + ".bin?v=" + encodeURIComponent(metaT.versao))
              .then(function (r) { return r.ok ? r.arrayBuffer().then(function (b) { return decodificarTerreno(new Uint8Array(b)); }) : (r.status === 404 ? null : Promise.reject(new Error("terreno " + r.status))); });
            cargaT[k].catch(function () { delete cargaT[k]; });
          }
          pedidos.push(cargaT[k].then(function (v) { return [k, v]; }));
        })(x + "_" + y);
      return Promise.all(pedidos).then(function (l) {
        var q = {}; l.forEach(function (p) { q[p[0]] = p[1]; });
        return { q: q, meta: metaT };
      });
    }

    /* monta o arquivo da escolha atual; o mesmo texto serve para estimar o tamanho e para baixar */
    var memo = { chave: "", texto: "", n: null };
    function gerar() {
      estado.giro = estado.forma === "quadrado" ? window.GabaritoGiro || 0 : 0;   // o ângulo escolhido na aba Baixar
      var chave = [estado.forma, estado.giro, estado.raio, estado.lote, estado.predios, estado.terreno, estado.ruas, estado.passo, estado.formato, estado.utmReal].join("|");
      if (memo.chave === chave) return Promise.resolve(memo);
      return Promise.all([estado.predios ? carregar() : [], estado.terreno ? terreno() : null, estado.ruas ? ruasCarregar() : []]).then(function (dados) {
        var r = montar(dados[0], lote, cod, [cx, cy], { raio: estado.raio, forma: estado.forma, giro: estado.giro, lotePlaca: estado.lote, predios: estado.predios, utmReal: estado.utmReal, alt: dados[1], passo: estado.passo, ruas: dados[2] });
        if (estado.terreno && r.cota === null) throw new Error("sem dado de terreno neste ponto; desmarque Terreno");
        /* crédito: só as fontes que entraram neste arquivo */
        var temRuas = estado.ruas && !!dados[2], pbh = estado.lote || estado.predios || estado.terreno, dadosDe = [];
        if (pbh) dadosDe.push("Prefeitura de Belo Horizonte/Prodabel (CC BY 4.0)");
        if (estado.predios) dadosDe.push("© colaboradores do OpenStreetMap e Overture Maps (ODbL)");
        else if (temRuas) dadosDe.push("© colaboradores do OpenStreetMap (ODbL)");
        var credito = "Gabarito · gabaritoarq.com.br" + (dadosDe.length ? " · Dados: " + dadosDe.join("; ") : "");
        var cab = [
          "Gabarito (gabaritoarq.com.br): entorno 3D do lote, " + (estado.forma === "quadrado" ? "quadrado de " + 2 * estado.raio + " m de lado" + (estado.giro ? ", girado " + estado.giro + " graus no sentido horário" : "") : "raio de " + estado.raio + " m"),
          credito,
          "Unidade: metro. Z para cima. Sistema: SIRGAS 2000 / UTM 23S (EPSG:31983)",
          estado.utmReal ? "Coordenadas em UTM real (mesmas do DXF do lote)" : "Origem deslocada: some E=" + r.origem[0] + " e N=" + r.origem[1] + " para voltar ao UTM"
        ];
        if (estado.lote) cab.push("Limite do lote: Cadastro Técnico da Prefeitura de Belo Horizonte / Prodabel (CC BY 4.0)");
        if (estado.predios) cab.push("Prédios: Overture Maps e OpenStreetMap (ODbL); altura: Prefeitura de Belo Horizonte (BHMap, 2015, CC BY 4.0); " + (pctSem || 0) + "% sem altura medida = 2 andares",
          "Prédios são blocos (sem telhado nem detalhe).");
        cab.push("Se o modelo aparecer deitado, troque Y por Z na importação.");
        if (estado.terreno) cab.push("Terreno: malha de " + estado.passo + " m a partir das curvas de nível de 1 m da Prefeitura de Belo Horizonte / Prodabel (2015), CC BY 4.0. Não substitui levantamento topográfico.",
          estado.utmReal ? "Z = altitude em metros" : "Z = 0 na cota do lote; some " + r.z0 + " m para a altitude");
        if (estado.ruas) cab.push(dados[2] ? "Ruas: eixos do OpenStreetMap (via OpenFreeMap, ODbL); a largura é estimada pela classe da via, não é o alinhamento oficial." : "Ruas: não consegui baixar agora; arquivo sem ruas.");
        /* DXF: o mesmo crédito desenhado fora do recorte, ao sul, sem tocar a geometria */
        var h = estado.raio / 75, textos = ["Gabarito - gabaritoarq.com.br"];
        if (pbh) textos.push("Dados: Prefeitura de Belo Horizonte/Prodabel (CC BY 4.0)");
        if (estado.predios) textos.push("© colaboradores do OpenStreetMap e Overture Maps (ODbL)");
        else if (temRuas) textos.push("© colaboradores do OpenStreetMap (ODbL)");
        var marca = { cab: cab, textos: textos, h: h, x: r.centro[0] - estado.raio, y: r.centro[1] - estado.raio - 8 - h, z: r.cota === null ? 0 : r.cota - r.z0 };
        var texto = estado.formato === "dxf" ? escreverDXF(r.grupos, marca) : estado.formato === "dae" ? escreverDAE(r.grupos, cab, credito) : escreverOBJ(r.grupos, cab);
        memo = { chave: chave, texto: texto, n: r.contagem, bytes: new Blob([texto]).size };
        return memo;
      });
    }
    /* download "em breve": a janela abre com todas as escolhas; só o ato de baixar mostra o aviso (script.js) */
    var EM_BREVE = !window.GabaritoLiberado;
    var tempo = 0, versao = 0;
    function estimar() {
      clearTimeout(tempo);
      var vazio = !(estado.lote || estado.predios || estado.terreno || estado.ruas);
      baixar.disabled = vazio;
      if (vazio) { tamEl.textContent = "Escolha ao menos um item."; return; }
      tamEl.textContent = "Calculando o tamanho…";
      var minha = ++versao;
      tempo = setTimeout(function () {
        gerar().then(function (m) {
          if (minha !== versao) return;
          var partes = [];
          if (estado.predios) partes.push((m.n.lote + m.n.entorno) + " prédios");
          if (estado.terreno) partes.push("terreno");
          if (estado.ruas) partes.push(m.n.ruas ? "ruas" : "sem ruas");
          tamEl.textContent = "Arquivo estimado: " + tamanho(m.bytes) + (partes.length ? " (" + partes.join(", ") + ")" : "");
        }).catch(function () { if (minha === versao) tamEl.textContent = "Não consegui estimar o tamanho."; });
      }, 120);
    }

    /* estudo de sol e sombra (sol.js, baixado só quando a pessoa abre): a mesma cena do download, com terreno de 5 m */
    var solJs = null;
    // quando: promessa que segura só a montagem (pesada), não o download. leve: para o estudo sobre o mapa da ficha, que já tem as
    // ruas e só usa o terreno para as sombras (sem ruas e com grade de 10 m a montagem cai a menos da metade)
    /* modo leve, fora da página (cena-worker.js): montar na própria página travava a tela por até 1 s num celular */
    var trabalhador = null;
    function emParalelo(raio, forma, quando) {
      var relevo = promT.then(function () { return metaT ? terrenoDados() : null; }).catch(function () { return null; });
      return Promise.all([carregar(), relevo, quando]).then(function (d) {
        return new Promise(function (ok, erro) {
          var w = trabalhador || (trabalhador = new Worker(MEU_JS.replace("mapa-exportar.js", "cena-worker.js")));
          var desistir = function (m) { trabalhador = null; try { w.terminate(); } catch (e) {} erro(new Error(m)); };
          var teto = setTimeout(function () { desistir("tempo"); }, 15000);
          w.onmessage = function (ev) { clearTimeout(teto); if (ev.data.pronto) ok(ev.data); else desistir(ev.data.erro); };
          w.onerror = function () { clearTimeout(teto); desistir("worker"); };
          w.postMessage({ js: MEU_JS, pedacos: d[0], lote: lote, cod: cod, centro: [cx, cy], raio: raio, forma: forma || "circulo", terreno: d[1] });
        });
      });
    }
    function cenaSol(raio, forma, quando, leve) {
      if (leve && window.Worker && MEU_JS.indexOf("mapa-exportar.js") >= 0) return emParalelo(raio, forma, quando).catch(function () { return cenaAqui(raio, forma, quando, leve); });
      return cenaAqui(raio, forma, quando, leve);
    }
    function cenaAqui(raio, forma, quando, leve) {
      var relevo = promT.then(function () { return metaT ? terreno(5) : null; }).catch(function () { return null; });
      return Promise.all([carregar(), relevo, leve ? null : ruasCarregar(), quando]).then(function (d) {
        return montar(d[0], lote, cod, [cx, cy], { raio: raio, forma: forma || "circulo", lotePlaca: true, predios: true, utmReal: false, alt: d[1], passo: leve ? 10 : 5, ruas: d[2] });
      });
    }
    /* o palco das abas Estudar e Levar (palco.js) usa a mesma cena, o mesmo mapa e o mesmo lote */
    window.GabaritoCena = { cena: cenaSol, centro: [cx, cy], lote: lote, utm: utm, map: map, el: el,
      endereco: el.getAttribute("data-endereco") || "" };
    document.dispatchEvent(new CustomEvent("gabarito-cena"));
    function abrirSol() {
      var caminho = (document.querySelector("[data-sol-js]") || {}).getAttribute;
      var src = caminho ? document.querySelector("[data-sol-js]").getAttribute("data-sol-js") : "/static/sol.js";
      if (!solJs) solJs = new Promise(function (ok, erro) {
        var sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = function () { solJs = null; sc.remove(); erro(new Error("sol.js")); };
        document.head.appendChild(sc);
      });
      solJs.then(function () {
        window.GabaritoSol.abrir({ cena: cenaSol, centro: [cx, cy], lote: lote, utm: utm, endereco: el.getAttribute("data-endereco") || "" });
        try { if (typeof window.gtag === "function") window.gtag("event", "sol_aberto"); } catch (e) { /* opcional */ }
      }).catch(function () { alert("Não consegui abrir o estudo agora. Tente de novo."); });
    }
    var botaoSol = document.createElement("button");
    botaoSol.type = "button"; botaoSol.className = "mapa-dxf mapa-sol" + (dxf ? "" : " mapa-sol-so");
    botaoSol.setAttribute("aria-haspopup", "dialog");
    botaoSol.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg> Sol e sombra';
    el.appendChild(botaoSol);
    botaoSol.addEventListener("click", abrirSol);
    document.querySelectorAll("[data-abre-sol]").forEach(function (b) { b.disabled = false; b.addEventListener("click", abrirSol); });

    var janela = null;
    function alternar(abrirPainel, peloHistorico) {
      if (abrirPainel === estado.aberto) return;
      estado.aberto = abrirPainel;
      if (abrirPainel) {
        fundo.hidden = false;
        painel.scrollTop = 0; fundo.scrollTop = 0;   // reabre sempre do começo (não onde a pessoa tinha parado)
        // a página atrás não rola e o "voltar" do celular fecha a janela (script.js)
        if (window.GabaritoJanela) janela = window.GabaritoJanela.abrir(function () { alternar(false, true); });
        requestAnimationFrame(function () { fundo.classList.add("aberto"); });
        estimar();
      } else {
        if (janela && window.GabaritoJanela && !peloHistorico) window.GabaritoJanela.fechou(janela);
        janela = null;
        fundo.classList.remove("aberto");
        ajuda.hidden = true; ajudaCoord.hidden = true; painel.hidden = false;
        setTimeout(function () { if (!estado.aberto) fundo.hidden = true; }, 260);
      }
      mostrarRaio(abrirPainel);
    }
    /* 1 m só até 150 m: ao escolher 1 m o raio vai para 150 m e os maiores ficam bloqueados */
    var botRaios = painel.querySelectorAll('[data-g=raio] button');
    function limitarRaio() {
      var um = estado.passo === 1 && estado.terreno;
      if (um) { estado.raio = 150; mostrarRaio(true); }
      botRaios.forEach(function (b) { b.disabled = um && +b.getAttribute("data-v") > 150; b.classList.toggle("on", +b.getAttribute("data-v") === estado.raio); });
    }
    function ajudaAberta(on, qual) { painel.hidden = on; ajuda.hidden = !(on && qual !== "coord"); ajudaCoord.hidden = !(on && qual === "coord"); }
    var quemAbriu = botao;
    botao.addEventListener("click", function () { quemAbriu = botao; alternar(true); });
    /* os mesmos downloads fora do mapa: linha do celular e fim da ficha */
    document.querySelectorAll("[data-abre-3d]").forEach(function (b) {
      b.disabled = false; b.classList.remove("sem-3d");
      b.addEventListener("click", function () { quemAbriu = b; alternar(true); });
    });
    painel.querySelector(".exportar-fechar").addEventListener("click", function () { alternar(false); quemAbriu.focus(); });
    fundo.addEventListener("click", function (e) { if (e.target === fundo) alternar(false); });
    painel.querySelector(".exportar-ajuda").addEventListener("click", function () { ajudaAberta(true); });
    painel.querySelector(".exportar-ajuda-coord").addEventListener("click", function () { ajudaAberta(true, "coord"); });
    fundo.querySelectorAll("[data-fecha-ajuda]").forEach(function (b) { b.addEventListener("click", function () { ajudaAberta(false); }); });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !estado.aberto) return;
      if (!ajuda.hidden || !ajudaCoord.hidden) ajudaAberta(false); else alternar(false);
    });

    painel.querySelectorAll("input[type=checkbox]").forEach(function (c) {
      c.addEventListener("change", function () { estado[c.getAttribute("data-k")] = c.checked; subLigado(); limitarRaio(); estimar(); });
    });
    painel.querySelectorAll(".exportar-seg[data-g]").forEach(function (grupo) {
      grupo.addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b) return;
        grupo.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); });
        var v = b.getAttribute("data-v"), g = grupo.getAttribute("data-g");
        if (g === "raio") { estado.raio = +v; mostrarRaio(true); }
        else if (g === "forma") { estado.forma = v; mostrarRaio(true); }
        else if (g === "formato") estado.formato = v;
        else if (g === "passo") { estado.passo = +v; limitarRaio(); }
        else { estado.utmReal = v === "utm"; nota(); }
        estimar();
      });
    });

    baixar.addEventListener("click", function () {
      if (EM_BREVE && window.GabaritoEmBreve) { window.GabaritoEmBreve("O download do entorno em 3D", "entorno_3d"); return; }
      erroEl.hidden = true;
      baixar.disabled = true; baixar.textContent = "Preparando…";
      gerar().then(function (m) {
        if (!m.n.lote && !m.n.entorno && !estado.lote) throw new Error("Nenhum prédio dentro do raio escolhido.");
        var blob = new Blob([m.texto], { type: "text/plain;charset=utf-8" });
        var nome = "gabarito-entorno-3d-" + estado.raio + "m." + estado.formato;
        if (window.GabaritoEntregar) window.GabaritoEntregar(blob, nome);
        else {
          var a = document.createElement("a"), u = URL.createObjectURL(blob);
          a.href = u; a.download = nome;
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
        }
        try { if (typeof window.gtag === "function") window.gtag("event", "baixar_entorno_3d", { formato: estado.formato, raio: estado.raio, lote: estado.lote, predios: estado.predios, terreno: estado.terreno }); } catch (e) { /* analytics é opcional */ }
      }).catch(function (e) {
        erroEl.textContent = "Não consegui montar o arquivo (" + (e && e.message ? e.message : "erro") + "). Tente de novo.";
        erroEl.hidden = false;
      }).then(function () { baixar.disabled = false; baixar.textContent = "Baixar"; });
    });
  }
})();
