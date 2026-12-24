/* Quais prédios ficam transparentes em volta do lote (roda num Web Worker, fora da tela, para o mapa não travar).

   Antes isto era feito na página, lendo a geometria dos ~37 mil prédios dos pedaços visíveis (até 240 ms de tela parada) e
   depois trocando os filtros (o mapa refazia todos os prédios no meio do voo). Aqui os pedaços são lidos direto da rede (o mapa
   reaproveita os mesmos do cache) e o mapa-3d.js já cria as camadas com os filtros certos, uma vez só.

   Recebe { urls: [{u, z, x, y}], cx, cy, cod, raioLote, raioDegrade, vizinho, teto, folga, camadas }
   Devolve { listas: [transparentes, camada 1, ... ], origens: [f dos prédios do lote] } ou { erro }. */
"use strict";
var dec = new TextDecoder();
function Leitor(b) { this.b = b; this.p = 0; }
Leitor.prototype.v = function () {
  var r = 0, m = 1, c;
  do { c = this.b[this.p++]; r += (c & 127) * m; m *= 128; } while (c > 127);   // multiplica: o código do lote passa de 32 bits
  return r;
};
Leitor.prototype.sub = function () { var n = this.v(), s = this.b.subarray(this.p, this.p + n); this.p += n; return s; };
Leitor.prototype.pula = function (t) { if (t === 0) this.v(); else if (t === 1) this.p += 8; else if (t === 2) { var n = this.v(); this.p += n; } else this.p += 4; };

function valor(b) {
  var l = new Leitor(b), r = null, d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  while (l.p < b.length) {
    var k = l.v(), c = k >> 3, t = k & 7;
    if (c === 1) r = dec.decode(l.sub());
    else if (c === 2) { r = d.getFloat32(l.p, true); l.p += 4; }
    else if (c === 3) { r = d.getFloat64(l.p, true); l.p += 8; }
    else if (c === 4 || c === 5) r = l.v();
    else if (c === 6) { var z = l.v(); r = z % 2 ? -(z + 1) / 2 : z / 2; }
    else l.pula(t);
  }
  return r;
}

function ler(buf, q, d, longe, cada) {
  var t = new Leitor(new Uint8Array(buf)), n = Math.pow(2, q.z);
  var kx = 111320 * Math.cos(d.cy * Math.PI / 180), ky = 110540;
  while (t.p < t.b.length) {
    var k = t.v();
    if (k >> 3 !== 3) { t.pula(k & 7); continue; }
    var c = new Leitor(t.sub()), nome = "", chaves = [], valores = [], fs = [], ext = 4096;
    while (c.p < c.b.length) {
      var kc = c.v(), i = kc >> 3;
      if (i === 1) nome = dec.decode(c.sub());
      else if (i === 2) fs.push(c.sub());
      else if (i === 3) chaves.push(dec.decode(c.sub()));
      else if (i === 4) valores.push(valor(c.sub()));
      else if (i === 5) ext = c.v();
      else c.pula(kc & 7);
    }
    if (nome !== "predios") continue;
    // do ponto do pedaço para metros em volta do centro do lote (dentro de ~1 km a latitude varia de forma praticamente linear)
    var lat = function (y) { return Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI; };
    var x0 = (q.x / n * 360 - 180 - d.cx) * kx, dx = 360 / n / ext * kx;
    var ycentro = (1 - Math.asinh(Math.tan(d.cy * Math.PI / 180)) / Math.PI) / 2 * n;   // linha do lote, em pedaços
    var passoLat = (lat(ycentro + 0.05) - lat(ycentro - 0.05)) / 0.1;                    // graus por pedaço, em volta do lote
    var y0 = (q.y - ycentro) * passoLat * ky, dy = passoLat / ext * ky;
    for (var j = 0; j < fs.length; j++) {
      var f = new Leitor(fs[j]), id = 0, tags = null, geo = null;
      while (f.p < f.b.length) {
        var kf = f.v(), cf = kf >> 3;
        if (cf === 1) id = f.v(); else if (cf === 2) tags = f.sub(); else if (cf === 4) geo = f.sub(); else f.pula(kf & 7);
      }
      if (!id || !geo) continue;                 // fora de lote: fica como está
      var g = new Leitor(geo), px = 0, py = 0, pts = [], fora = false;
      while (g.p < geo.length) {
        var cmd = g.v(), op = cmd & 7, vezes = cmd >> 3;
        if (op === 7) continue;
        while (vezes--) {
          var a = g.v(), b = g.v();
          px += (a >> 1) ^ -(a & 1); py += (b >> 1) ^ -(b & 1);
          var mx = x0 + px * dx, my = y0 + py * dy;
          if (!pts.length && id !== d.cod && mx * mx + my * my > longe * longe) { fora = true; break; }
          pts.push(mx, my);
        }
        if (fora) break;
      }
      if (fora) continue;
      var h = 6, org = 3, l = new Leitor(tags || new Uint8Array(0));
      while (l.p < l.b.length) { var ch = chaves[l.v()], vl = valores[l.v()]; if (ch === "h") h = vl || 6; else if (ch === "f") org = vl; }
      cada(id, pts, h, org);
    }
  }
}

self.onmessage = function (ev) {
  var d = ev.data;
  var limiteMax = d.raioLote + d.teto, longe = Math.max(d.raioDegrade, limiteMax) + 250;
  Promise.all(d.urls.map(function (q) {
    return fetch(q.u).then(function (r) { return r.ok ? r.arrayBuffer() : r.status === 404 ? null : Promise.reject(new Error("pedaço " + r.status)); });
  })).then(function (bufs) {
    var todos = new Map(), perto = new Set(), origens = [];
    bufs.forEach(function (b, i) {
      if (!b) return;
      ler(b, d.urls[i], d, longe, function (id, pts, h, org) {
        if (id === d.cod) { origens.push(org); return; }
        var antes = todos.get(id);
        if (antes) antes.push(pts); else todos.set(id, [pts]);
        var lim = d.raioLote + Math.max(d.vizinho, Math.min(h * 1.2, d.teto)); lim *= lim;
        for (var p = 0; p < pts.length; p += 2) if (pts[p] * pts[p] + pts[p + 1] * pts[p + 1] < lim) { perto.add(id); break; }
      });
    });
    // degradê: camadas de vizinhos a partir dos transparentes, por uma grade de células de `folga` metros
    var G = d.folga, R2 = d.raioDegrade * d.raioDegrade, grade = new Map(), camada = new Map();
    var chave = function (gx, gy) { return (gx + 5000) * 10000 + gy + 5000; };
    todos.forEach(function (lista, id) {
      lista.forEach(function (pts) {
        for (var p = 0; p < pts.length; p += 2) {
          if (pts[p] * pts[p] + pts[p + 1] * pts[p + 1] > R2) continue;
          var k = chave(Math.floor(pts[p] / G), Math.floor(pts[p + 1] / G)), s = grade.get(k);
          if (!s) grade.set(k, s = new Set());
          s.add(id);
        }
      });
    });
    var borda = Array.from(perto), listas = [Array.from(perto)];
    for (var n = 1; n <= d.camadas; n++) {
      var prox = [];
      borda.forEach(function (id) {
        todos.get(id).forEach(function (pts) {
          for (var p = 0; p < pts.length; p += 2) {
            var gx = Math.floor(pts[p] / G), gy = Math.floor(pts[p + 1] / G);
            for (var ax = -1; ax <= 1; ax++) for (var ay = -1; ay <= 1; ay++) {
              var cel = grade.get(chave(gx + ax, gy + ay));
              if (cel) cel.forEach(function (o) { if (!perto.has(o) && !camada.has(o)) { camada.set(o, n); prox.push(o); } });
            }
          }
        });
      });
      listas.push(prox); borda = prox;
    }
    listas.forEach(function (l) { l.sort(function (a, b) { return a - b; }); });
    self.postMessage({ listas: listas, origens: origens });
  }).catch(function (e) { self.postMessage({ erro: String(e && e.message || e) }); });
};
