/* "Onde dá?" v5: a pergunta ao contrário, respondida como uma ficha.
   Reaproveita o motor da v1 (carga do índice, IndexedDB, val(), linha()).
   Numa passada só, para cada lote: quais perguntas ele passa. Daí saem
   - o total e os "não verificados" (lote que só não entra porque falta o dado de UMA pergunta);
   - a contagem de cada opção de cada pergunta mantendo as outras (o número que leva à resposta, lição da v2);
   - os candidatos por bairro SEM a pergunta do lugar (o lado direito soma por regional);
   - duas listas de exemplos (maior múltiplo do terreno, maior terreno).
   Nulo nunca vira "não": sem o dado, o lote fica de fora e é contado como não verificado.
   Cada lote leva um número de 32 bits com as opções em que ele passa (PASSA, calculado uma vez na abertura): a pergunta
   vira conta de bits e responde em dezenas de ms, em vez de reler sete colunas com expressão regular a cada clique. */
"use strict";
importScripts("/static/busca-worker.js" + self.location.search);   // o mesmo ?v= da página

var MASC = null;   // 1 = entra na última pergunta
// posições em meta.bits.restr
var BITS_PATR = (1 << 3) | (1 << 11) | (1 << 12) | (1 << 14);   // tombado, entorno IEPHA, entorno IPHAN, proteção municipal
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

/* ---------- as respostas de cada lote em bits ---------- */
var BIT = {}, MASCARA = {}, BIT_NV = { z: 1 << 20, c: 1 << 21, pt: 1 << 22, rs: 1 << 23 }, DONO = [];   // DONO[bit] = [campo, posição]
(function () {
  var b = 0;
  CAMPOS.forEach(function (c) {
    BIT[c] = {}; MASCARA[c] = 0;
    OPC[c].forEach(function (op, k) { if (!op) return; BIT[c][op] = 1 << b; MASCARA[c] |= 1 << b; DONO[b] = [c, k]; b++; });
  });
})();
var PASSA = null, Q_INI = null, Q_LOTES = null;   // Q_*: lotes agrupados por quadrado do mapa
function preparar() {
  var zb = new Uint32Array(256), zonas = META.dicts.zonas; zb[255] = BIT_NV.z;
  zonas.forEach(function (n, k) { for (var g in GRUPO_Z) if (GRUPO_Z[g].test(n)) zb[k] = BIT.z[g]; });
  PASSA = new Uint32Array(N);
  var nq = META.contornos.quadrados.length, qd = COL.quad.a, Z = COL.zona.a;
  Q_INI = new Uint32Array(nq + 1); Q_LOTES = new Uint32Array(N);
  for (var i = 0; i < N; i++) {
    var p = zb[Z[i]];
    for (var c = 1; c < CAMPOS.length; c++) {
      var nome = CAMPOS[c], ops = OPC[nome];
      for (var o = 1; o < ops.length; o++) {
        var t = testa(nome, ops[o], i);
        if (t === 1) p |= BIT[nome][ops[o]]; else if (t === 2) { p |= BIT_NV[nome]; break; }
      }
    }
    PASSA[i] = p; Q_INI[qd[i] + 1]++;
  }
  for (var k = 0; k < nq; k++) Q_INI[k + 1] += Q_INI[k];
  var pos = Q_INI.slice();
  for (i = 0; i < N; i++) Q_LOTES[pos[qd[i]]++] = i;
}

/* modo arquiteto: faixas numéricas, zonas, ADEs e restrições. 1 passa, 0 não passa, 2 falta o dado */
function coluna(nome) {
  var c = COL[nome], temNulo = c.nulo !== undefined && c.nulo !== null && c.nulo !== "NaN";
  return { a: c.a, esc: c.esc, f: c.f, nulo: temNulo ? c.nulo : -1 };
}
function preparaArq(a) {
  var p = { faixas: [], zonas: null, ades: 0, com: 0, sem: 0 };
  Object.keys(a.f || {}).forEach(function (k) {
    var v = a.f[k]; if (!v || (k !== "pot" && !COL[k])) return;
    p.faixas.push({ pot: k === "pot", c: coluna(k === "pot" ? "ca_max" : k), lo: v[0] == null ? -Infinity : +v[0], hi: v[1] == null ? Infinity : +v[1] });
  });
  if (a.z && a.z.length) { p.zonas = new Uint8Array(256); a.z.forEach(function (z) { var k = META.dicts.zonas.indexOf(z); if (k >= 0) p.zonas[k] = 1; }); }
  (a.ad || []).forEach(function (n) { var j = META.bits.ades.indexOf(n); if (j >= 0) p.ades |= 1 << j; });
  Object.keys(a.r || {}).forEach(function (n) { if (a.r[n] === 1) p.com |= 1 << +n; else p.sem |= 1 << +n; });
  return p;
}
function testaArq(p, i) {
  var falta = false;
  for (var k = 0; k < p.faixas.length; k++) {
    var f = p.faixas[k], v = f.c.a[i];
    if (v !== v || v === f.c.nulo) { falta = true; continue; }
    v /= f.c.esc;
    if (f.pot) v *= COL.area.a[i];
    if (v < f.lo || v > f.hi) return 0;
  }
  if (p.zonas) { var z = COL.zona.a[i]; if (z === 255) falta = true; else if (!p.zonas[z]) return 0; }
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

var FILTRO = null;
function passa(i) {
  var f = FILTRO; if (!f) return true;
  if (f.ref) {
    var r = f.ref, ar = COL.area.a[i];
    if (f.zref >= 0 && COL.zona.a[i] !== f.zref) return false;
    if (r.aMin && (ar < r.aMin || ar > r.aMax)) return false;
  }
  if (f.pede & ~PASSA[i]) return false;
  return !f.arq || testaArq(f.arq, i) === 1;
}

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
  var arq = q.arq ? preparaArq(q.arq) : null, nvArq = 0;
  var pede = 0; CAMPOS.forEach(function (c) { if (q[c] && BIT[c][q[c]]) pede |= BIT[c][q[c]]; });
  FILTRO = { pede: pede, arq: arq, ref: ref, zref: zref };
  var porBit = new Uint32Array(DONO.length), semFiltro = {}; CAMPOS.forEach(function (c) { semFiltro[c] = 0; });
  // glebas (> 1 ha) e zonas de grande equipamento/preservação dominariam as listas: vão para uma lista à parte,
  // que só aparece quando a resposta não tem mais nada (sem isso, "verde a preservar" ficava sem nenhum exemplo)
  var foraLista = new Uint8Array(256); META.dicts.zonas.forEach(function (z, k) { if (/^(AGE|PA-)/.test(z)) foraLista[k] = 1; });
  var Z = COL.zona.a, topGP = new Top(60), topGA = new Top(60), topM2 = new Top(60), topMen = new Top(60);

  for (var i = 0; i < N; i++) {
    if (ref) {
      if (zref >= 0 && Z[i] !== zref) continue;
      if (ref.aMin && (ar[i] < ref.aMin || ar[i] > ref.aMax)) continue;
      if (ref.i === i) continue;
    }
    var b = br[i] === 65535 ? nb : br[i];
    var noL = !noLugar || noLugar[b] === 1;
    if (noL) base++;
    basePB[b]++;
    var p = PASSA[i], falta = pede & ~p;
    if (falta) {
      if (!noL || arq || (falta & (falta - 1))) continue;   // mais de uma pergunta não bate
      var nome = DONO[31 - Math.clz32(falta)][0];
      semFiltro[nome]++;
      for (var x = p & MASCARA[nome]; x; x &= x - 1) porBit[31 - Math.clz32(x & -x)]++;
      if (p & BIT_NV[nome]) fora[nome]++;
      continue;
    }
    if (arq) { var ta = testaArq(arq, i); if (ta !== 1) { if (ta === 2 && noL) nvArq++; continue; } }
    livre[b]++;
    if (!noL) continue;
    for (x = p & 0xFFFFF; x; x &= x - 1) porBit[31 - Math.clz32(x & -x)]++;

    MASC[i] = 1; total++; porBairro[b]++; porQuad[qd[i]]++;
    // "quanto se pode construir": o múltiplo do terreno (o que o cartão mostra); o tamanho só desempata
    var semCa = cm.a[i] === cm.nulo, pm = semCa ? -1 : cm.a[i] / cm.esc * 1e6 + Math.min(ar[i], 999999);
    if (ar[i] > 10000 || foraLista[Z[i]]) { glebas++; topGP.pôr(pm, i); topGA.pôr(ar[i], i); continue; }
    topPot.pôr(pm, i);
    topArea.pôr(ar[i], i);
    if (arq) { if (!semCa) topM2.pôr(cm.a[i] / cm.esc * ar[i], i); topMen.pôr(-ar[i], i); }
  }
  CAMPOS.forEach(function (c) { cont[c][0] = total + semFiltro[c]; });
  porBit.forEach(function (n, k) { cont[DONO[k][0]][DONO[k][1]] = n; });
  var soGlebas = !topArea.l.length && glebas > 0;
  var bairros = [];
  for (var k = 0; k <= nb; k++) if (porBairro[k]) bairros.push([k, porBairro[k]]);
  bairros.sort(function (x, y) { return y[1] - x[1]; });
  var lin = function (t) { return t.l.map(function (x) { var l = linha(x[1]); l.quad = qd[x[1]]; return l; }); };
  var contOut = {}; CAMPOS.forEach(function (c) { contOut[c] = Array.prototype.slice.call(cont[c]); });
  self.postMessage({ t: "resposta", req: m.req, total: total, base: base, fora: fora, nvArq: nvArq, cont: contOut,
    livre: livre, basePB: basePB, porQuad: porQuad, bairros: bairros.slice(0, 15), nBairros: bairros.length, glebas: glebas, soGlebas: soGlebas,
    listas: { pot: lin(soGlebas ? topGP : topPot), area: lin(soGlebas ? topGA : topArea), m2: lin(topM2), menor: lin(topMen) } }, [livre.buffer, basePB.buffer, porQuad.buffer]);
}

function quadrado(m) {
  // cods: o número do lote, o mesmo id dos prédios 3D (/predios), para o voo acender o prédio de cada lote
  // todos: o número de TODOS os lotes do quadrado, para o mapa mostrar só os prédios do bairro escolhido
  var br = COL.bairro.a, out = [], cont = {}, cods = [], todos = {}, fora = {}, ch = COL.cod_hi, cl = COL.cod_lo;
  for (var k = Q_INI[m.k]; k < Q_INI[m.k + 1]; k++) {
    var i = Q_LOTES[k], cod = ch ? ch.a[i] * 1e8 + cl.a[i] : 0;
    if (ch) todos[i] = cod;
    if (br[i] !== 65535) cont[br[i]] = (cont[br[i]] || 0) + 1;
    if (!passa(i)) fora[i] = 1;
    if (MASC && MASC[i]) { out.push(i); if (ch) cods.push(cod); }
  }
  var nomes = Object.keys(cont).sort(function (x, y) { return cont[y] - cont[x]; }).slice(0, 2)
    .map(function (b) { return META.dicts.bairros[b]; });
  self.postMessage({ t: "quadrado", req: m.req, k: m.k, linhas: out, cods: cods, todos: todos, fora: fora, bairros: nomes });
}

// onde ficam 90% dos lotes em cada medida (as dicas do modo arquiteto): amostra de 1 em cada 9 lotes, só para orientar
function escalas(m) {
  var out = {};
  m.campos.forEach(function (n) {
    var c = coluna(n === "pot" ? "ca_max" : n), v = [];
    for (var i = 0; i < N; i += 9) { var x = c.a[i]; if (x !== x || x === c.nulo) continue; v.push(x / c.esc * (n === "pot" ? COL.area.a[i] : 1)); }
    v = Float64Array.from(v).sort(); if (v.length) out[n] = [v[Math.floor(v.length * 0.05)], v[Math.floor(v.length * 0.95)]];
  });
  self.postMessage({ t: "escalas", req: m.req, e: out });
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

// o retrato de um lugar, sem a pergunta: quanto se constrói, patrimônio, risco, eixo de comércio e terreno grande.
// Não mexe na máscara do mapa. Sem o dado, o lote conta como não verificado, nunca como "não".
function retrato(m) {
  var br = COL.bairro.a, nb = META.dicts.bairros.length, no = null;
  if (m.bairros) { no = new Uint8Array(nb + 1); m.bairros.forEach(function (b) { no[b] = 1; }); }
  var r = { n: 0, baixo: 0, medio: 0, alto: 0, caNv: 0, pt: 0, ptNv: 0, rs: 0, rsNv: 0, ce: 0, grande: 0 };
  for (var i = 0; i < N; i++) {
    if (no && !no[br[i] === 65535 ? nb : br[i]]) continue;
    var p = PASSA[i]; r.n++;
    if (p & BIT.c.baixo) r.baixo++; else if (p & BIT.c.medio) r.medio++; else if (p & BIT.c.alto) r.alto++; else r.caNv++;
    if (p & BIT.pt.sim) r.pt++; else if (p & BIT_NV.pt) r.ptNv++;
    if (p & BIT.rs.sim) r.rs++; else if (p & BIT_NV.rs) r.rsNv++;
    if (p & BIT.ce.sim) r.ce++;
    if (p & BIT.a["1000-"]) r.grande++;
  }
  self.postMessage({ t: "retrato", req: m.req, r: r });
}

self.onmessage = function (e) {
  var m = e.data || {};
  try {
    if (m.t === "iniciar") iniciar(m.base);
    else if (m.t === "perguntar") perguntar(m);
    else if (m.t === "quadrado") quadrado(m);
    else if (m.t === "regionais") regionais(m);
    else if (m.t === "escalas") escalas(m);
    else if (m.t === "retrato") retrato(m);
    else if (m.t === "perto") perto(m);
    else if (m.t === "linha") { var l = linha(m.i); l.quad = COL.quad.a[m.i]; l.fora = !passa(m.i); self.postMessage({ t: "linha", req: m.req, l: l }); }
  } catch (err) { aviso(err && err.message || err); }
};
