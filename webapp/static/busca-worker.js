/* Busca reversa ("Encontrar lotes"): o índice de todos os lotes de BH mora AQUI, num Web Worker.
   A página só manda os filtros e recebe de volta números em typed arrays (transferidos, sem cópia):
   a tela nunca trava, nem com 365 mil lotes. Formato do índice: docs/busca_reversa.md.
   Nulo NUNCA vira zero: cada leitura devolve null quando o valor bruto é o "nulo" da coluna. */
"use strict";

var META = null, N = 0, COL = {}, BASE = "/busca/";
var atual = new Uint32Array(0), atualId = 0;   // resultado da última filtragem, já ordenado


var TIPOS = { u8: Uint8Array, u16: Uint16Array, u32: Uint32Array, i32: Int32Array, f32: Float32Array };

function aviso(msg) { self.postMessage({ t: "erro", msg: String(msg) }); }

/* ---------- cache do índice no IndexedDB (chave = versão do meta): a 2ª visita não baixa nada ----------
   Qualquer falha (modo privado, cota, navegador sem IndexedDB) só faz baixar de novo. Guarda UMA versão. */
function abrirDB() {
  return new Promise(function (ok, erro) {
    if (!self.indexedDB) return erro(new Error("sem IndexedDB"));
    var r = indexedDB.open("gabarito-busca", 1);
    r.onupgradeneeded = function () { r.result.createObjectStore("arq"); };
    r.onsuccess = function () { ok(r.result); };
    r.onerror = function () { erro(r.error); };
  });
}
function guardado(chave) {
  return abrirDB().then(function (db) {
    return new Promise(function (ok) {
      var q = db.transaction("arq", "readonly").objectStore("arq").get(chave);
      q.onsuccess = function () { db.close(); ok(q.result instanceof ArrayBuffer ? q.result : null); };
      q.onerror = function () { db.close(); ok(null); };
    });
  }).catch(function () { return null; });
}
function guardar(chave, buf) {
  abrirDB().then(function (db) {
    var tx = db.transaction("arq", "readwrite"), st = tx.objectStore("arq");
    st.clear();   // versão antiga sai: não acumula dezenas de MB
    st.put(buf, chave);   // o IndexedDB copia (structured clone); as colunas seguem usando buf
    tx.oncomplete = tx.onerror = tx.onabort = function () { db.close(); };
  }).catch(function () {});
}

/* ---------- carregamento (com progresso real) ---------- */
function tamanhoEsperado(meta) {
  var fim = 0;
  meta.colunas.forEach(function (c) {
    var T = TIPOS[c.tipo]; if (!T) return;
    fim = Math.max(fim, c.offset + meta.n * T.BYTES_PER_ELEMENT);
  });
  return fim;
}

function baixar(url, total) {
  return fetch(url, { cache: "default" }).then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    // o servidor manda com Content-Encoding: gzip; o navegador descompacta e o que chega aqui já é o tamanho real.
    // O total vem do meta.json (soma das colunas), não do Content-Length (que é o compactado).
    if (!r.body || !r.body.getReader) return r.arrayBuffer();
    var leitor = r.body.getReader(), buf = new Uint8Array(total), rec = 0, ultimo = 0, extra = [];
    function passo() {
      return leitor.read().then(function (p) {
        if (p.done) {
          if (extra.length) {   // veio maior que o esperado: junta tudo (não deve acontecer)
            var tudo = new Uint8Array(rec), k = 0;
            tudo.set(buf.subarray(0, Math.min(rec, total)), 0); k = Math.min(rec, total);
            extra.forEach(function (e) { tudo.set(e, k); k += e.length; });
            return tudo.buffer;
          }
          return rec === total ? buf.buffer : buf.slice(0, rec).buffer;
        }
        var v = p.value;
        if (rec + v.length <= total) buf.set(v, rec); else extra.push(v);
        rec += v.length;
        var agora = Date.now();
        if (agora - ultimo > 60) { ultimo = agora; self.postMessage({ t: "progresso", rec: rec, total: total }); }
        return passo();
      });
    }
    return passo();
  });
}

function iniciar(base) {
  BASE = base || BASE;
  var t0 = Date.now();
  fetch(BASE + "meta.json", { cache: "no-cache" }).then(function (r) {
    if (!r.ok) throw new Error("meta HTTP " + r.status);
    return r.json();
  }).then(function (meta) {
    META = meta; N = meta.n;
    var total = tamanhoEsperado(meta);
    self.postMessage({ t: "meta", meta: meta, total: total });   // a página já monta os filtros enquanto o índice desce
    self.postMessage({ t: "progresso", rec: 0, total: total });
    var chave = "indice:" + BASE + ":" + (meta.gerado || "") + ":" + total;
    return guardado(chave).then(function (buf) {
      if (buf && buf.byteLength >= total) { self.postMessage({ t: "progresso", rec: total, total: total }); return buf; }
      return baixar(BASE + "indice.bin" + (meta.gerado ? "?v=" + encodeURIComponent(meta.gerado) : ""), total).then(function (b) {
        if (meta.gerado && b.byteLength >= total) guardar(chave, b);
        return b;
      });
    }).then(function (buf) {
      if (buf.byteLength < total) throw new Error("índice incompleto (" + buf.byteLength + " de " + total + " bytes)");
      meta.colunas.forEach(function (c) {
        var T = TIPOS[c.tipo];
        if (!T || c.offset % T.BYTES_PER_ELEMENT) return;
        COL[c.nome] = { a: new T(buf, c.offset, N), esc: c.escala || 1, nulo: c.nulo, f: c.tipo === "f32" };
      });
      ["lon", "lat", "area"].forEach(function (k) { if (!COL[k]) throw new Error("coluna " + k + " ausente"); });

      centralidade();
      return municipal(meta);
    }).then(function () { pronto(Date.now() - t0); });
  }).catch(function (e) { aviso(e && e.message || e); });
}

/* CR e OM-4 não têm CAmax na Lei 11.181/19 (Anexo XII, tabela 10), e o índice vem sem número. O teto é (art. 45 e 108):
   CR = CAcent 5,0; OM-4 em área de centralidade = CAcent 1,2; OM-4 fora dela = o básico, 1,0.
   Fica sem número onde há exceção que o índice não resolve (ADEs, fundo de vale, projeto viário, operação urbana)
   e no OM-4 só em parte dentro de centralidade. CAREGRA: 1 = CR, 2 = centralidade, 3 = OM-4 básico.
   Conferido lote a lote com a ficha em 30/12/2026 (engine/viabilidade.py, parametros_ca), mais três casos em que o índice
   dizia outro número: 2 = OM e OP com 90% ou mais do lote em centralidade local usam o CAcent; 4 = Agee até 720 m² não
   passa do básico (t.10); 5 = Aeis-1, cujo CA é sobre a área bruta: sem número por lote. */
var CAREGRA = null, CACENT = { "OM-1": 1.5, "OM-2": 1.6, "OM-3": 2, "OP-1": 2.4, "OP-2": 3.6 };
function centralidade() {
  CAREGRA = null;
  var C = COL.ca_max, Z = COL.zona, R = COL.restr, A = COL.ades, CE = COL.centr;
  if (!C || !Z || !R || !A || !CE) return;
  var zonas = META.dicts.zonas.map(function (z) { return z.cod || z; }), ades = (META.bits && META.bits.ades) || [];
  var cr = zonas.indexOf("CR"), om4 = zonas.indexOf("OM-4"), semAde = 0;
  ades.forEach(function (n, j) { if (/Bacia da Pampulha|^ADE Pampulha|Santa Tereza|Cidade Jardim|Estoril/.test(n.cod || n)) semAde |= 1 << j; });
  var semCamada = 0x8000 | (1 << 4) | (1 << 9) | (1 << 10);
  C.a = C.a.slice();   // o índice guardado no navegador continua como veio
  CAREGRA = new Uint8Array(N);
  var cent = new Uint16Array(256), agee = zonas.indexOf("AGEE"), aeis1 = zonas.indexOf("AEIS-1"), AR = COL.area.a, CB = COL.ca_bas;
  zonas.forEach(function (n, k) { if (CACENT[n]) cent[k] = Math.round(CACENT[n] * C.esc); });
  if (CB) CB.a = CB.a.slice();
  for (var i = 0; i < N; i++) {
    var z = Z.a[i];
    if (cent[z] && CE.a[i] >= 90 && C.a[i] !== C.nulo && !(A.a[i] & semAde) && !(R.a[i] & semCamada)) { C.a[i] = cent[z]; CAREGRA[i] = 2; continue; }
    if (z === agee && AR[i] <= 720 && C.a[i] !== C.nulo) { C.a[i] = CB && CB.a[i] !== CB.nulo ? CB.a[i] : C.nulo; CAREGRA[i] = 4; continue; }
    if (z === aeis1) { C.a[i] = C.nulo; if (CB) CB.a[i] = CB.nulo; CAREGRA[i] = 5; continue; }
    if ((z !== cr && z !== om4) || C.a[i] !== C.nulo || (A.a[i] & semAde) || (R.a[i] & semCamada)) continue;
    var regra = z === cr ? 1 : CE.a[i] >= 50 ? 2 : CE.a[i] === 0 ? 3 : 0;
    if (!regra) continue;
    CAREGRA[i] = regra;
    C.a[i] = Math.round([0, 5, 1.2, 1][regra] * C.esc);
  }
}

/* proteção do Município (conjuntos urbanos e paisagísticos): o índice não traz, a ficha mostra. Um bit por lote num arquivo
   à parte (scripts/gerar_busca_municipal.py), que entra na posição 14 das restrições. Arquivo ausente ou de outra data:
   segue sem ele e meta.municipal fica falso, para a página dizer que não verificou. */
var BIT_MUN = 14;
function municipal(meta) {
  return fetch("/static/onde-municipal.bin?v=" + encodeURIComponent(meta.gerado || "")).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (buf) {
    var R = COL.restr; if (!buf || !R) return;
    var b = new Uint8Array(buf), data = String.fromCharCode.apply(null, b.subarray(0, 10));
    if (data !== meta.gerado || b.length !== 10 + Math.ceil(N / 8)) return;
    R.a = R.a.slice();
    for (var i = 0; i < N; i++) if (b[10 + (i >> 3)] >> (i & 7) & 1) R.a[i] |= 1 << BIT_MUN;
    if (Array.isArray(meta.bits.restr) && meta.bits.restr.length === BIT_MUN) meta.bits.restr.push("Proteção municipal (conjunto urbano ou paisagístico)");
    meta.municipal = true;
  }).catch(function () {});
}

function pronto(ms) {
  if (self.preparar) self.preparar();   // onde-worker.js: contas feitas uma vez só
  self.postMessage({ t: "pronto", meta: Object.assign({}, META), n: N, ms: ms });
}

/* ---------- leitura de um valor (null = não verificado) ---------- */
function val(nome, i) {
  var c = COL[nome]; if (!c) return null;
  var v = c.a[i];
  if (c.f && isNaN(v)) return null;
  if (c.nulo !== undefined && c.nulo !== null && c.nulo !== "NaN" && v === c.nulo) return null;
  return c.esc !== 1 ? v / c.esc : v;
}

/* ---------- filtragem ---------- */
function conjunto(lista, tam) {
  if (!lista || !lista.length) return null;
  var s = new Uint8Array(tam); lista.forEach(function (k) { if (k >= 0 && k < tam) s[k] = 1; });
  return s;
}

// chave ordenável: float32 -> uint32 (mesma ordem), invertida (maior primeiro) e com o índice no fim, num float64 exato
var F1 = new Float32Array(1), U1 = new Uint32Array(F1.buffer);
function chaveDesc(x) {
  F1[0] = x; var b = U1[0];
  b = (b & 0x80000000) ? (~b >>> 0) : (b | 0x80000000) >>> 0;
  return (0xFFFFFFFF - b);
}

function filtrar(m) {
  var t0 = performance.now(), f = m.f || {};
  var A = COL.area.a, Z = COL.zona && COL.zona.a, B = COL.bairro && COL.bairro.a, V = COL.vazio && COL.vazio.a;
  var CM = COL.ca_max && COL.ca_max.a, CB = COL.ca_bas && COL.ca_bas.a, CT = COL.construida && COL.construida.a;
  var TP = COL.tipo && COL.tipo.a, US = COL.uso22 && COL.uso22.a, PD = COL.padrao && COL.padrao.a, NT = COL.natureza && COL.natureza.a;
  var ANO = COL.ano && COL.ano.a, ALT = COL.alt15 && COL.alt15.a, UN = COL.unid && COL.unid.a;
  var RS = COL.restr && COL.restr.a, AD = COL.ades && COL.ades.a, CE = COL.centr && COL.centr.a, MO = COL.moradia && COL.moradia.a;
  var nCM = COL.ca_max ? COL.ca_max.nulo : -1, eCM = COL.ca_max ? COL.ca_max.esc : 1;
  var nCB = COL.ca_bas ? COL.ca_bas.nulo : -1, eCB = COL.ca_bas ? COL.ca_bas.esc : 1;
  var nALT = COL.alt15 ? COL.alt15.nulo : -1, eALT = COL.alt15 ? COL.alt15.esc : 1;
  var nUN = COL.unid ? COL.unid.nulo : -1, nANO = COL.ano ? COL.ano.nulo : 0;
  var dic = META.dicts || {};
  var sZ = conjunto(f.zonas, 256), sB = conjunto(f.bairros, 65536), sV = conjunto(f.vazio, 256);
  var sT = conjunto(f.tipos, 256), sU = conjunto(f.usos, 256), sP = conjunto(f.padroes, 256), sN = conjunto(f.naturezas, 256);
  var aMin = +f.aMin || 0, aMax = +f.aMax || 0, potMin = +f.potMin || 0, potMax = +f.potMax || 0, folgaMin = +f.folgaMin || 0;
  // "sem projeto aprovado desde Y": última aprovação antes de jan/Y. Nulo (fora da série) = não verificado: fica de fora
  var AP = COL.aprov && COL.aprov.a, nAP = COL.aprov ? COL.aprov.nulo : 0;
  var aprovAntes = +f.aprovAntes || 0, limAp = aprovAntes ? (aprovAntes - 1900) * 12 + 1 : 0;
  // histogramas (escala log10) da área e do potencial: contagem por faixa com os OUTROS filtros valendo
  var H = f.hist || {}, NB = +H.nb || 40, hA = H.area || [1, 5], hP = H.pot || [1.5, 5.5];
  var kA = NB / (hA[1] - hA[0]), kP = NB / (hP[1] - hP[0]), LG = Math.LN10;
  var binA = function (x) { var b = Math.floor((Math.log(Math.max(x, 1e-9)) / LG - hA[0]) * kA); return b < 0 ? 0 : b >= NB ? NB - 1 : b; };
  var binP = function (x) { var b = Math.floor((Math.log(Math.max(x, 1e-9)) / LG - hP[0]) * kP); return b < 0 ? 0 : b >= NB ? NB - 1 : b; };
  // área visível do mapa: bb = [oeste, sul, leste, norte]; soVis = só os lotes dentro dela
  var bb = Array.isArray(f.bbox) && f.bbox.length === 4 ? f.bbox : null, soVis = !!(f.soVis && bb), nVis = 0;
  var caUsadoMax = f.caUsadoMax == null || f.caUsadoMax === "" ? -1 : +f.caUsadoMax;
  var anoMin = +f.anoMin || 0, anoMax = +f.anoMax || 0, altMax = +f.altMax || 0, unidMax = +f.unidMax || 0;
  var restrMask = (+f.restrMask || 0) >>> 0, adeModo = f.adeModo || "qualquer", adeMask = (+f.adeMask || 0) >>> 0;
  var centr = !!f.centr, moradia = !!f.moradia;
  if ((adeModo === "so" || adeModo === "evitar") && !adeMask) adeMask = 0xFFFFFFFF;
  if (adeModo === "fora") { adeModo = "evitar"; adeMask = 0xFFFFFFFF; }

  // facetas: contagem de cada opção com TODOS os outros filtros valendo (o filtro da própria faceta é ignorado)
  var fz = new Uint32Array(256), fb = new Uint32Array(65536), fv = new Uint32Array(256), ft = new Uint32Array(256),
      fu = new Uint32Array(256), fp = new Uint32Array(256), fn = new Uint32Array(256);
  var ha = new Uint32Array(NB), hp = new Uint32Array(NB), fap = new Uint32Array(256);
  var ids = new Uint32Array(N), k = 0, somaArea = 0, somaPot = 0, potVerif = 0;
  var bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9, LON = COL.lon.a, LAT = COL.lat.a;

  for (var i = 0; i < N; i++) {
    var a = A[i];
    var cm = CM ? CM[i] : nCM, temCM = cm !== nCM, pot = temCM ? a * cm / eCM : -1;
    var ct = CT ? CT[i] : NaN;
    if (folgaMin && !(temCM && !isNaN(ct) && pot - ct >= folgaMin)) continue;
    if (caUsadoMax >= 0) {
      var cb = CB ? CB[i] : nCB;
      if (cb === nCB || cb === 0 || isNaN(ct)) continue;
      if (ct / (a * cb / eCB) * 100 > caUsadoMax) continue;
    }
    if (anoMin || anoMax) { var an = ANO ? ANO[i] : nANO; if (an === nANO || (anoMin && an < anoMin) || (anoMax && an > anoMax)) continue; }
    if (altMax) { var al = ALT ? ALT[i] : nALT; if (al === nALT || al / eALT > altMax) continue; }
    if (unidMax) { var un = UN ? UN[i] : nUN; if (un === nUN || un > unidMax) continue; }
    // bit 15 = restrições não verificadas neste lote: com o filtro ligado, fica de fora (não dá para garantir)
    if (restrMask && RS && ((RS[i] & restrMask) || (RS[i] & 0x8000))) continue;
    if (adeModo === "so" && !(AD && (AD[i] & adeMask))) continue;
    if (adeModo === "evitar" && AD && (AD[i] & adeMask)) continue;
    if (centr && !(CE && CE[i] > 0)) continue;
    if (moradia && !(MO && MO[i] === 0)) continue;
    var lo = LON[i], la = LAT[i], dentro = bb ? lo >= bb[0] && lo <= bb[2] && la >= bb[1] && la <= bb[3] : false;
    if (soVis && !dentro) continue;

    var z = Z ? Z[i] : 255, b = B ? B[i] : 65535, v = V ? V[i] : 0, tp = TP ? TP[i] : 255, us = US ? US[i] : 255,
        pd = PD ? PD[i] : 255, nt = NT ? NT[i] : 0;
    var falhas = 0, qual = 0;
    if (sZ && !sZ[z]) { falhas++; qual = 1; }
    if (sB && !sB[b]) { falhas++; qual = 2; }
    if (sV && !sV[v]) { falhas++; qual = 3; }
    if (sT && !sT[tp]) { falhas++; qual = 4; }
    if (sU && !sU[us]) { falhas++; qual = 5; }
    if (sP && !sP[pd]) { falhas++; qual = 6; }
    if (sN && !sN[nt]) { falhas++; qual = 7; }
    if (a < aMin || (aMax && a > aMax)) { falhas++; qual = 8; }
    if ((potMin || potMax) && !(temCM && (!potMin || pot >= potMin) && (!potMax || pot <= potMax))) { falhas++; qual = 9; }
    var ap = AP ? AP[i] : nAP, apAno = ap === nAP ? 0 : Math.min(255, 1 + Math.floor((ap - 1) / 12));   // 0 = fora da série
    if (aprovAntes && (ap === nAP || ap >= limAp)) { falhas++; qual = 10; }
    if (falhas > 1) continue;
    if (falhas === 1) {
      if (qual === 1) fz[z]++; else if (qual === 2) fb[b]++; else if (qual === 3) fv[v]++; else if (qual === 4) ft[tp]++;
      else if (qual === 5) fu[us]++; else if (qual === 6) fp[pd]++; else if (qual === 7) fn[nt]++;
      else if (qual === 8) ha[binA(a)]++; else if (qual === 9) { if (temCM) hp[binP(pot)]++; } else fap[apAno]++;
      continue;
    }
    fz[z]++; fb[b]++; fv[v]++; ft[tp]++; fu[us]++; fp[pd]++; fn[nt]++;
    ha[binA(a)]++; if (temCM) hp[binP(pot)]++; fap[apAno]++;
    if (dentro) nVis++;
    ids[k++] = i;
    somaArea += a; if (temCM) { somaPot += pot; potVerif++; }
    if (lo < bx0) bx0 = lo; if (lo > bx1) bx1 = lo; if (la < by0) by0 = la; if (la > by1) by1 = la;
  }
  var tFiltro = performance.now() - t0;
  ids = ordenar(ids.subarray(0, k), m.ordem || "folga");
  atual = ids; atualId = m.id;
  var copia = ids.slice();
  var out = {
    t: "resultado", id: m.id, total: k, ids: copia, ms: Math.round(performance.now() - t0), msFiltro: Math.round(tFiltro),
    bbox: k ? [bx0, by0, bx1, by1] : null, somaArea: somaArea, somaPot: somaPot, potVerif: potVerif,
    facetas: { zona: fz.slice(0, (dic.zonas || []).length), bairro: fb.slice(0, (dic.bairros || []).length), vazio: fv,
               tipo: ft.slice(0, (dic.tipos || []).length), uso: fu.slice(0, (dic.usos22 || []).length),
               padrao: fp.slice(0, (dic.padroes || []).length), natureza: fn.slice(0, (dic.naturezas || []).length),
               area: ha, pot: hp, aprov: fap },
    nVis: bb ? nVis : null
  };
  var tr = [copia.buffer]; Object.keys(out.facetas).forEach(function (q) { tr.push(out.facetas[q].buffer); });
  self.postMessage(out, tr);
}

function ordenar(ids, ordem) {
  var n = ids.length; if (n < 2) return new Uint32Array(ids);
  var A = COL.area.a, CM = COL.ca_max && COL.ca_max.a, nCM = COL.ca_max ? COL.ca_max.nulo : -1, eCM = COL.ca_max ? COL.ca_max.esc : 1;
  var CT = COL.construida && COL.construida.a, ANO = COL.ano && COL.ano.a, nANO = COL.ano ? COL.ano.nulo : 0;
  var ch = new Float64Array(n), MUL = 1048576;   // 2^20 > 365 mil lotes; 2^32 * 2^20 = 2^52 < 2^53: inteiro exato
  for (var k = 0; k < n; k++) {
    var i = ids[k], x;
    if (ordem === "area") x = A[i];
    else if (ordem === "pot") x = CM && CM[i] !== nCM ? A[i] * CM[i] / eCM : -Infinity;
    else if (ordem === "ano") x = ANO && ANO[i] !== nANO ? ANO[i] : -Infinity;
    else x = CM && CM[i] !== nCM && CT && !isNaN(CT[i]) ? A[i] * CM[i] / eCM - CT[i] : -Infinity;   // folga
    ch[k] = chaveDesc(x) * MUL + k;   // k (posição) desempata e volta a ser lido abaixo
  }
  var out = new Uint32Array(n);
  if (n <= TOPO * 3) {
    ch.sort();   // ordenação numérica nativa: rápida, sem função de comparação
    for (var j = 0; j < n; j++) out[j] = ids[ch[j] % MUL];
    return out;
  }
  // muitos lotes: só os TOPO primeiros precisam de ordem (lista vai até 3 mil, planilha até 5 mil); o resto
  // só vira ponto no mapa. Escolher o corte é O(n), em vez de ordenar 300 mil números a cada filtro.
  var corte = kEsimo(ch.slice(), TOPO - 1), topo = new Float64Array(TOPO), a = 0, b = TOPO;
  for (var q = 0; q < n; q++) { if (ch[q] <= corte) topo[a++] = ch[q]; else out[b++] = ids[q]; }
  topo.sort();
  for (var t = 0; t < TOPO; t++) out[t] = ids[topo[t] % MUL];
  return out;
}
var TOPO = 6000;
function kEsimo(v, k) {   // valor que ficaria na posição k se v estivesse em ordem (seleção de Hoare; as chaves são únicas)
  var l = 0, r = v.length - 1;
  while (l < r) {
    var x = v[(l + r) >> 1], i = l, j = r;
    while (i <= j) {
      while (v[i] < x) i++;
      while (v[j] > x) j--;
      if (i <= j) { var tmp = v[i]; v[i] = v[j]; v[j] = tmp; i++; j--; }
    }
    if (k <= j) r = j; else if (k >= i) l = i; else break;
  }
  return v[k];
}

/* ---------- um lote por inteiro (prévia, lista, CSV) ---------- */
function nomeDe(dicNome, v) {
  var d = (META.dicts || {})[dicNome];
  return v == null || !d || d[v] == null ? null : d[v];
}
function bitsDe(lista, mask) {
  if (!lista || !mask) return [];
  var nomes = Array.isArray(lista) ? lista : Object.keys(lista).sort(function (x, y) { return lista[x] - lista[y]; });
  var pos = Array.isArray(lista) ? null : lista, out = [];
  nomes.forEach(function (nome, k) { var b = pos ? pos[nome] : k; if (b < 32 && ((mask >>> b) & 1)) out.push(nome); });
  return out;
}
function mesAno(m) {
  if (m == null) return null;
  // (ano − 1900)·12 + mês; 0 = nenhuma (já virou null antes)
  var a = 1900 + Math.floor((m - 1) / 12), mm = ((m - 1) % 12) + 1;
  return (mm < 10 ? "0" : "") + mm + "/" + a;
}
function linha(i) {
  var a = val("area", i), cb = val("ca_bas", i), cm = val("ca_max", i), ct = val("construida", i);
  var hi = val("cod_hi", i), lo = val("cod_lo", i), cod = null;
  if (hi != null && lo != null) { var s = String(lo); while (s.length < 8) s = "0" + s; cod = String(hi) + s; while (cod.length < 12) cod = "0" + cod; }
  var bits = META.bits || {};
  var potB = a != null && cb != null ? a * cb : null, potM = a != null && cm != null ? a * cm : null;
  return {
    i: i, cod: cod, lon: val("lon", i), lat: val("lat", i), area: a, larg: val("larg", i),
    bairro: nomeDe("bairros", val("bairro", i)), zona: nomeDe("zonas", val("zona", i)), mista: val("zona_mista", i) === 1,
    caMin: val("ca_min", i), caBas: cb, caMax: cm, caRegra: CAREGRA ? CAREGRA[i] : 0, construida: ct, unid: val("unid", i),
    padrao: nomeDe("padroes", val("padrao", i)), tipo: nomeDe("tipos", val("tipo", i)), uso22: nomeDe("usos22", val("uso22", i)),
    ano: val("ano", i), alt15: val("alt15", i), pegada: val("pegada", i), situ: nomeDe("situacoes", val("situ", i)),
    vazio: val("vazio", i), restr: bitsDe(bits.restr, (val("restr", i) || 0) & 0x7FFF), restrNV: !!((val("restr", i) || 0) & 0x8000), ades: bitsDe(bits.ades, val("ades", i)),
    centr: val("centr", i), natureza: nomeDe("naturezas", val("natureza", i)), moradia: val("moradia", i),
    proj: val("proj", i), obra: val("obra", i), aprov: mesAno(val("aprov", i)),
    potBas: potB, potMax: potM, folga: potM != null && ct != null ? potM - ct : null,
    caUsado: ct != null && potB ? ct / potB * 100 : null
  };
}

/* ---------- CSV (até 5 mil, na ordem da lista) ---------- */
function csv(limite) {
  var n = Math.min(atual.length, limite || 5000);
  var br = function (x, d) { return x == null ? "não verificado" : (d ? x.toFixed(d) : String(Math.round(x))).replace(".", ","); };
  // célula de texto começando com = + - @ (ou tab/CR) vira fórmula no Excel: prefixa apóstrofo
  var q = function (s) { s = s == null ? "não verificado" : String(s); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  var cab = ["codigo_ctm", "bairro", "zona", "area_m2", "ca_basico", "ca_maximo", "potencial_ca_basico_m2", "potencial_ca_maximo_m2",
    "area_construida_m2", "folga_m2", "ca_basico_ja_usado_pct", "tipo_construtivo", "uso_2022", "padrao", "ano_construcao", "altura_2015_m",
    "unidades", "ultima_aprovacao", "vazio", "restricoes", "ades", "moradia", "natureza", "lat", "lon", "ficha"];
  var vv = META.valores || {}, VZ = vv.vazio || ["ocupado", "só uma fonte", "provável", "confirmado"], MO = vv.moradia || ["admitida", "restrita", "proibida", "indefinida"];
  var linhas = [cab.join(";")];
  for (var k = 0; k < n; k++) {
    var l = linha(atual[k]);
    linhas.push([q(l.cod), q(l.bairro), q(l.zona), br(l.area), br(l.caBas, 2), br(l.caMax, 2), br(l.potBas), br(l.potMax),
      br(l.construida), br(l.folga), br(l.caUsado), q(l.tipo), q(l.uso22), q(l.padrao), l.ano == null ? "não verificado" : l.ano,
      br(l.alt15, 1), l.unid == null ? "não verificado" : l.unid, l.aprov || "não verificado", l.vazio == null ? "não verificado" : VZ[l.vazio] || l.vazio,
      q(l.restrNV ? "não verificadas" : l.restr.join(", ") || "nenhuma das camadas"), q(l.ades.join(", ") || "nenhuma"), q(MO[l.moradia] || "não verificado"), q(l.natureza),
      l.lat == null ? "" : l.lat.toFixed(6).replace(".", ","), l.lon == null ? "" : l.lon.toFixed(6).replace(".", ","),
      l.lat == null ? "" : "https://gabaritoarq.com.br/consulta?lat=" + l.lat.toFixed(6) + "&lon=" + l.lon.toFixed(6)].join(";"));
  }
  return { texto: "\uFEFF" + linhas.join("\r\n"), n: n, total: atual.length };
}

self.onmessage = function (e) {
  var m = e.data || {};
  try {
    if (m.t === "iniciar") iniciar(m.base);
    else if (!META || !COL.area) return;
    else if (m.t === "filtrar") filtrar(m);
    else if (m.t === "linhas") {
      var fim = Math.min(m.ate, atual.length), out = [];
      for (var k = m.de; k < fim; k++) out.push(linha(atual[k]));
      self.postMessage({ t: "linhas", id: atualId, req: m.req, de: m.de, linhas: out });
    } else if (m.t === "linha") self.postMessage({ t: "linha", req: m.req, l: linha(m.i) });
    else if (m.t === "vis") {   // só o mapa mexeu (filtro "área visível" desligado): conta os do resultado atual dentro da tela
      var q = m.bbox, LO = COL.lon.a, LA = COL.lat.a, nv = 0;
      for (var j = 0; j < atual.length; j++) { var ii = atual[j], x = LO[ii], y = LA[ii]; if (x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3]) nv++; }
      self.postMessage({ t: "vis", req: m.req, id: atualId, n: nv });
    }
    else if (m.t === "csv") { var c = csv(m.limite); self.postMessage({ t: "csv", req: m.req, texto: c.texto, n: c.n, total: c.total }); }
  } catch (err) { aviso(err && err.message || err); }
};
