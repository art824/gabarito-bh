/* "Onde dá?" v5: a pergunta ao contrário, respondida como uma ficha.
   Reaproveita o motor da v1 (carga do índice, IndexedDB, val(), linha()).
   Numa passada só, para cada lote: quais perguntas ele passa. Daí saem
   - o total e os "não verificados" (lote que só não entra porque falta o dado de UMA pergunta);
   - a contagem de cada opção de cada pergunta mantendo as outras (o número que leva à resposta, lição da v2);
   - os candidatos por bairro SEM a pergunta do lugar (o lado direito soma por regional);
   - duas listas de exemplos (maior múltiplo do terreno, maior terreno).
   Nulo nunca vira "não": sem o dado, o lote fica de fora e é contado como não verificado. */
"use strict";
importScripts("/static/busca-worker.js");

var MASC = null;   // 1 = entra na última pergunta
// posições em meta.bits.restr
var BITS_PATR = (1 << 3) | (1 << 11) | (1 << 12);   // tombado, entorno IEPHA, entorno IPHAN
var BITS_RISCO = (1 << 1) | (1 << 2);                // escorregamento, inundação

// opções de cada pergunta (mesma ordem dos botões da página). Enquadramento de 23/12: transparência urbana,
// perguntas que um morador ou estudante faz; nada de programa, vazio ou preço.
var OPC = {
  z: ["", "pref", "mod", "pres", "cent", "social"],
  c: ["", "baixo", "medio", "alto"],
  a: ["", "0-360", "360-1000", "1000-"],
  pt: ["", "sim"],
  ad: ["", "sim"],
  ce: ["", "sim"],
  rs: ["", "sim"]
};
var CAMPOS = ["z", "c", "a", "pt", "ad", "ce", "rs"];
var GRUPO_Z = { pref: /^OP-/, mod: /^OM-/, pres: /^PA-/, cent: /^CR$/, social: /^(ZEIS|AEIS)/ };

// 1 passa, 0 não passa, 2 não verificado
function testa(campo, op, i) {
  if (!op) return 1;
  if (campo === "z") {
    var zs = COL.zona.a[i]; if (zs === 255) return 2;
    return GRUPO_Z[op].test(META.dicts.zonas[zs]) ? 1 : 0;
  }
  if (campo === "c") {
    var cm = COL.ca_max, c = cm.a[i];
    if (c === cm.nulo) return 2;
    var v = c / cm.esc;
    return (op === "baixo" ? v <= 1 : op === "medio" ? v > 1 && v <= 2 : v > 2) ? 1 : 0;
  }
  if (campo === "a") {
    var ar = COL.area.a[i], pz = op.split("-"), lo = +pz[0] || 0, hi = pz[1] ? +pz[1] : Infinity;
    return (lo ? ar > lo : ar >= 0) && ar <= hi ? 1 : 0;   // "até 360" inclui o 360
  }
  if (campo === "pt" || campo === "rs") {
    var r = COL.restr.a[i];
    if (r & 0x8000) return 2;
    return r & (campo === "pt" ? BITS_PATR : BITS_RISCO) ? 1 : 0;
  }
  if (campo === "ad") return COL.ades.a[i] ? 1 : 0;
  if (campo === "ce") return COL.centr.a[i] > 0 ? 1 : 0;
  return 1;
}

/* modo arquiteto: faixas numéricas, zonas, ADEs e restrições. 1 passa, 0 não passa, 2 falta o dado */
function preparaArq(a) {
  var p = { faixas: [], zonas: null, ades: 0, com: 0, sem: 0 };
  Object.keys(a.f || {}).forEach(function (k) { p.faixas.push([k, a.f[k][0], a.f[k][1]]); });
  if (a.z && a.z.length) { p.zonas = {}; a.z.forEach(function (z) { p.zonas[z] = 1; }); }
  (a.ad || []).forEach(function (n) { var j = META.bits.ades.indexOf(n); if (j >= 0) p.ades |= 1 << j; });
  Object.keys(a.r || {}).forEach(function (n) { if (a.r[n] === 1) p.com |= 1 << +n; else p.sem |= 1 << +n; });
  return p;
}
function testaArq(p, i) {
  var falta = false;
  for (var k = 0; k < p.faixas.length; k++) {
    var f = p.faixas[k], v;
    if (f[0] === "pot") { var ar = val("area", i), cm = val("ca_max", i); v = ar == null || cm == null ? null : ar * cm; }
    else v = val(f[0], i);
    if (v == null) { falta = true; continue; }
    if ((f[1] != null && v < f[1]) || (f[2] != null && v > f[2])) return 0;
  }
  if (p.zonas) { var z = COL.zona.a[i]; if (z === 255) falta = true; else if (!p.zonas[META.dicts.zonas[z]]) return 0; }
  if (p.ades && !(COL.ades.a[i] & p.ades)) return 0;
  if (p.com || p.sem) {
    var r = COL.restr.a[i];
    if (r & 0x8000) falta = true;
    else if ((r & p.com) !== p.com || (r & p.sem)) return 0;
  }
  return falta ? 2 : 1;
}

// lista ordenada curta (inserção): guarda os K melhores por chave decrescente
function Top(K) { this.K = K; this.l = []; }
Top.prototype.pôr = function (ch, i) {
  var l = this.l;
  if (l.length >= this.K && ch <= l[l.length - 1][0]) return;
  var k = l.length; while (k > 0 && l[k - 1][0] < ch) k--;
  l.splice(k, 0, [ch, i]); if (l.length > this.K) l.pop();
};

function perguntar(m) {
  var q = m.q || {}, br = COL.bairro.a, qd = COL.quad.a, ar = COL.area.a, cm = COL.ca_max;
  var nb = META.dicts.bairros.length, nq = META.contornos.quadrados.length;
  var noLugar = null;
  if (q.bairros) { noLugar = new Uint8Array(nb + 1); q.bairros.forEach(function (b) { noLugar[b] = 1; }); }
  var cont = {}; CAMPOS.forEach(function (c) { cont[c] = new Uint32Array(OPC[c].length); });
  var livre = new Uint32Array(nb + 1);    // candidatos por bairro sem a pergunta do lugar
  var porBairro = new Uint32Array(nb + 1), porQuad = new Uint32Array(nq);
  var fora = { z: 0, c: 0, pt: 0, rs: 0 }, total = 0, base = 0, glebas = 0;
  var basePB = new Uint32Array(nb + 1);   // lotes por bairro (para a % de cada regional)
  var topPot = new Top(60), topArea = new Top(60);   // 60 para a página espalhar os exemplos por bairro
  var ref = q.ref || null;   // "parecidos com este lote": zona e faixa de área da ficha de origem
  var zref = -1; if (ref && ref.zona) zref = META.dicts.zonas.indexOf(ref.zona);
  MASC = new Uint8Array(N);
  var res = new Uint8Array(CAMPOS.length);
  var arq = q.arq ? preparaArq(q.arq) : null, nvArq = 0;

  for (var i = 0; i < N; i++) {
    if (ref) {
      if (zref >= 0 && COL.zona.a[i] !== zref) continue;
      if (ref.aMin && (ar[i] < ref.aMin || ar[i] > ref.aMax)) continue;
      if (ref.i === i) continue;
    }
    var b = br[i] === 65535 ? nb : br[i];
    var noL = !noLugar || (br[i] !== 65535 && noLugar[br[i]]);
    if (noL) base++;
    basePB[b]++;
    var falhas = 0, qual = -1;
    for (var c = 0; c < CAMPOS.length; c++) {
      var t = testa(CAMPOS[c], q[CAMPOS[c]] || "", i); res[c] = t;
      if (t !== 1) { falhas++; qual = c; }
    }
    if (arq && falhas === 0) { var ta = testaArq(arq, i); if (ta !== 1) { if (ta === 2 && noL) nvArq++; falhas = 2; } }
    if (falhas === 0) livre[b]++;
    if (!noL) continue;
    if (falhas === 0) {
      for (c = 0; c < CAMPOS.length; c++) {
        var ops = OPC[CAMPOS[c]], cc = cont[CAMPOS[c]];
        for (var o = 0; o < ops.length; o++) if (ops[o] === (q[CAMPOS[c]] || "") || testa(CAMPOS[c], ops[o], i) === 1) cc[o]++;
      }
    } else if (falhas === 1) {
      var nome = CAMPOS[qual], op2 = OPC[nome];
      for (o = 0; o < op2.length; o++) if (testa(nome, op2[o], i) === 1) cont[nome][o]++;
      if (res[qual] === 2 && nome in fora) fora[nome]++;
      continue;
    } else continue;

    MASC[i] = 1; total++; porBairro[b]++; porQuad[qd[i]]++;
    // glebas (> 1 ha) e zonas de grande equipamento/preservação dominariam as listas: contadas à parte
    var zs = COL.zona.a[i], zn = zs === 255 ? "" : META.dicts.zonas[zs];
    if (ar[i] > 10000 || /^(AGE|PA-)/.test(zn)) { glebas++; continue; }
    // "quanto se pode construir": o múltiplo do terreno (o que o cartão mostra); o tamanho só desempata
    var pm = cm.a[i] === cm.nulo ? -1 : cm.a[i] / cm.esc * 1e6 + Math.min(ar[i], 999999);
    topPot.pôr(pm, i);
    topArea.pôr(ar[i], i);
  }
  var bairros = [];
  for (var k = 0; k <= nb; k++) if (porBairro[k]) bairros.push([k, porBairro[k]]);
  bairros.sort(function (x, y) { return y[1] - x[1]; });
  var lin = function (t) { return t.l.map(function (x) { var l = linha(x[1]); l.quad = qd[x[1]]; return l; }); };
  var contOut = {}; CAMPOS.forEach(function (c) { contOut[c] = Array.prototype.slice.call(cont[c]); });
  self.postMessage({ t: "resposta", req: m.req, total: total, base: base, fora: fora, nvArq: nvArq, cont: contOut,
    livre: livre, basePB: basePB, porQuad: porQuad, bairros: bairros.slice(0, 15), nBairros: bairros.length, glebas: glebas,
    listas: { pot: lin(topPot), area: lin(topArea) } }, [livre.buffer, basePB.buffer, porQuad.buffer]);
}

function quadrado(m) {
  // cods: o número do lote, o mesmo id dos prédios 3D (/predios), para o voo acender o prédio de cada lote
  var qd = COL.quad.a, br = COL.bairro.a, out = [], cont = {}, cods = [], ch = COL.cod_hi, cl = COL.cod_lo;
  for (var i = 0; i < N; i++) {
    if (qd[i] !== m.k) continue;
    if (br[i] !== 65535) cont[br[i]] = (cont[br[i]] || 0) + 1;
    if (MASC && MASC[i]) { out.push(i); if (ch) cods.push(ch.a[i] * 1e8 + cl.a[i]); }
  }
  var todos = {};   // o número de TODOS os lotes do quadrado: o mapa usa para mostrar só os prédios do bairro escolhido
  if (ch) for (i = 0; i < N; i++) if (qd[i] === m.k) todos[i] = ch.a[i] * 1e8 + cl.a[i];
  var nomes = Object.keys(cont).sort(function (x, y) { return cont[y] - cont[x]; }).slice(0, 2)
    .map(function (b) { return META.dicts.bairros[b]; });
  self.postMessage({ t: "quadrado", req: m.req, k: m.k, linhas: out, cods: cods, todos: todos, bairros: nomes });
}

// o lote mais perto de lon/lat (para "parecidos com este": a ficha manda só lat/lon)
function perto(m) {
  var lon = COL.lon.a, lat = COL.lat.a, best = -1, d = Infinity;
  for (var i = 0; i < N; i++) {
    var dx = lon[i] - m.lon, dy = lat[i] - m.lat, dd = dx * dx + dy * dy;
    if (dd < d) { d = dd; best = i; }
  }
  var l = best >= 0 ? linha(best) : null;
  if (l) l.quad = COL.quad.a[best];
  self.postMessage({ t: "perto", req: m.req, l: l, dist: Math.sqrt(d) * 111000 });
}

// regionais: cada bairro entra na regional que contém o centro dos seus lotes (aproximado na divisa)
function dentro(x, y, aneis) {
  var d = false;
  aneis.forEach(function (r) {
    for (var a = 0, b = r.length - 1; a < r.length; b = a++) {
      if ((r[a][1] > y) !== (r[b][1] > y) && x < (r[b][0] - r[a][0]) * (y - r[a][1]) / (r[b][1] - r[a][1]) + r[a][0]) d = !d;
    }
  });
  return d;
}
function regionais(m) {
  var nb = META.dicts.bairros.length, sx = new Float64Array(nb), sy = new Float64Array(nb), n = new Uint32Array(nb);
  var br = COL.bairro.a, lon = COL.lon.a, lat = COL.lat.a;
  for (var i = 0; i < N; i++) { var b = br[i]; if (b === 65535) continue; sx[b] += lon[i]; sy[b] += lat[i]; n[b]++; }
  var membros = m.regionais.map(function () { return []; }), centros = [];
  for (var k = 0; k < nb; k++) {
    if (!n[k]) { centros.push(null); continue; }
    var x = sx[k] / n[k], y = sy[k] / n[k]; centros.push([x, y]);
    for (var j = 0; j < m.regionais.length; j++) if (m.pular.indexOf(j) < 0 && dentro(x, y, m.regionais[j].aneis)) { membros[j].push(k); break; }
  }
  self.postMessage({ t: "regionais", req: m.req, membros: membros, centros: centros });
}

self.onmessage = function (e) {
  var m = e.data || {};
  try {
    if (m.t === "iniciar") iniciar(m.base);
    else if (m.t === "perguntar") perguntar(m);
    else if (m.t === "quadrado") quadrado(m);
    else if (m.t === "regionais") regionais(m);
    else if (m.t === "perto") perto(m);
    else if (m.t === "linha") { var l = linha(m.i); l.quad = COL.quad.a[m.i]; self.postMessage({ t: "linha", req: m.req, l: l }); }
  } catch (err) { aviso(err && err.message || err); }
};
