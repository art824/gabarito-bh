/* Fatos e nomes do lote, um só lugar para as cinco entradas: tudo sai da própria ficha ou das mesmas contas das abas. */
(function () {
  "use strict";
  var ficha = document.querySelector("article.ficha"), el = document.getElementById("mapa-lote");
  if (!ficha || !el) return;
  var LAT = parseFloat(el.dataset.lat), LON = parseFloat(el.dataset.lon);
  var meta = document.getElementById("ficha-meta");

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function limpo(n) { return n ? n.textContent.replace(/\s+/g, " ").trim() : ""; }
  function cel(rotulo) {
    var k = [].filter.call(ficha.querySelectorAll(".cel .k"), function (x) { return limpo(x) === rotulo; })[0];
    return k ? limpo(k.parentNode.querySelector(".v")) : "";
  }
  function pot(rotulo) {
    var k = [].filter.call(ficha.querySelectorAll(".pot-card .pot-k"), function (x) { return limpo(x) === rotulo; })[0];
    return k ? limpo(k.parentNode.querySelector(".pot-v")) : "";
  }
  function br(n) { return Math.round(n).toLocaleString("pt-BR"); }
  /* na ficha o milhar tem ponto ("7.622 m²"); nas células do cadastro o ponto é decimal ("1524.41 m²") */
  function numero(t) {
    var m = /(\d[\d.]*)(,\d+)?\s*m²/.exec(t || "");
    if (!m) return 0;
    var s = /^\d{1,3}(\.\d{3})+$/.test(m[1]) ? m[1].replace(/\./g, "") : m[1];
    return parseFloat(s + (m[2] ? m[2].replace(",", ".") : "")) || 0;
  }
  function titulo(s) {
    return s.toLocaleLowerCase("pt-BR").split(" ").map(function (p, i) {
      return i && /^(de|da|do|das|dos|e)$/.test(p) ? p : p.charAt(0).toLocaleUpperCase("pt-BR") + p.slice(1);
    }).join(" ");
  }
  function virgula(s) { return String(s).replace(/(\d)\.(\d)/g, "$1,$2"); }

  var endereco = (el.dataset.endereco || "").trim(), m = /^(.*?)[\s,]+(\d+[A-Za-z]?)$/.exec(endereco);
  var area = numero(cel("Área do terreno · CTM")) || numero(cel("Área do terreno · IPTU"));
  var F = {
    esc: esc, br: br,
    rua: titulo(m ? m[1] : endereco) || "Lote consultado", numero: m ? m[2] : "",
    bairro: (meta && meta.dataset.bairro) || "", zona: (meta && meta.dataset.zona) || "",
    area: area, areaTxt: area ? br(area) + " m²" : "",
    testada: virgula(cel("Testada · CTM") || cel("Testada")),
    caB: virgula(cel("CA básico")), caM: virgula(cel("CA máx")),
    basico: numero(pot("Potencial básico")), maximo: numero(pot("Potencial máximo")),
    unidades: /\d/.test(pot("Unidades máx.")) ? pot("Unidades máx.") : ""
  };

  /* as ressalvas que a ficha mostra: aparecem em toda entrada */
  var av = [];
  var prot = ["federal", "estadual", "municipal"].filter(function (n) { return cel("Proteção " + n) === "Sim"; });
  if (prot.length) av.push("Consta proteção cultural " + prot.join(" e ") + ": há regras próprias de altura, recuos e fachada que valem acima da regra geral.");
  [].forEach.call(ficha.querySelectorAll(".cel-aviso"), function (c) {
    if (/Área de Interesse Cultural/.test(c.textContent)) av.push("Área de Interesse Cultural: o que ela exige aqui não foi verificado.");
  });
  if (/^Sim/.test(cel("Área de Preservação Permanente (APP)"))) av.push("Atinge área de preservação permanente (APP): parte não pode ser construída.");
  var geo = limpo(ficha.querySelector(".geocodificado span"));
  if (/estimado/.test(geo)) av.push("O ponto do número é estimado: confira se é o seu lote.");
  else if (/ponto no mapa/.test(geo)) av.push("Local marcado por ponto no mapa: confira se é o seu lote.");
  F.avisos = av;
  F.avisoHTML = function (classe) {
    return av.length ? '<p class="gab-aviso ' + (classe || "") + '">' + av.map(esc).join(" ") + "</p>" : "";
  };

  /* nomes das abas, lidos das próprias abas */
  F.nomes = {};
  [].forEach.call(ficha.querySelectorAll(".abas [data-aba]"), function (b) { F.nomes[b.dataset.aba] = limpo(b.querySelector("b")); });

  /* "A lei": a zona e os coeficientes */
  F.lei = function () {
    var ca = F.caB && F.caM ? "Coeficiente " + F.caB + " sem pagar, até " + F.caM + " com potencial pago. " : "";
    return { n: F.zona || "Não verificado", s: "zona do lote", l: "Zona do lote. " + ca + "Recuos, altura e proteções, com a fonte." };
  };
  /* "Estudos": quanto de área construída está em jogo (sempre teórico; o que passa do básico é pago) */
  F.estudar = function () {
    var b = F.basico, x = F.maximo;
    if (b && x && x > b) return { n: br(b) + " a " + br(x) + "\u00a0m²", s: "de construção em teoria; acima de " + br(b) + " é pago",
      l: "de área construída em teoria: acima de " + br(b) + " m² é potencial pago. Os estudos testam o que cabe de fato, o sol e o vento." };
    if (b) return { n: br(b) + "\u00a0m²", s: "de construção em teoria, sem pagar", l: "de área construída em teoria. Os estudos testam o que cabe de fato, o sol e o vento." };
    return { n: F.areaTxt || "Não verificado", s: "de terreno", l: "de terreno. Os estudos testam o que cabe nele, o sol e o vento." };
  };
  F.entorno3dBreve = /em breve/.test(limpo(ficha.querySelector("#lv-entorno small")));
  F.levar = function () {
    var dxf = !!ficha.querySelector('[data-levar="dxf"]'), tres = F.entorno3dBreve ? " Entorno 3D em breve." : " Entorno em 3D.";
    if (dxf && !F.entorno3dBreve) return { n: "3D", s: "terreno e entorno do lote", l: "O terreno e o entorno em 3D, o lote em CAD, o link desta ficha e as sombras." };
    return { n: dxf ? "DXF" : "PNG", s: dxf ? "o lote para o CAD" : "imagem e link da ficha", l: (dxf ? "O lote em CAD, o link desta ficha e as sombras." : "O link desta ficha e as sombras.") + tres };
  };

  /* ---------- números de fora da ficha, com as mesmas contas das abas ---------- */
  function uma(fazer) {
    var p = null;
    return function () { if (!p) { p = fazer(); p.catch(function () { p = null; }); } return p; };
  }
  function ok(r) { if (!r.ok) throw new Error(r.status); return r.json(); }
  function dist(x, y) { return Math.hypot((x - LON) * 111320 * Math.cos(LAT * Math.PI / 180), (y - LAT) * 110540); }

  F.transporte = uma(function () {
    var M = window.TransporteMotor;
    if (!M) return Promise.reject(new Error("sem motor"));
    return M.carrega().then(function () {
      var R = M.analisa(LON, LAT, "p");
      var destinos = R.destinos.filter(function (d) { return d.k !== "hospital"; }).map(function (d) {
        var a = Math.max(1, Math.round(d.d * 1.25 / 80)), ape = a <= 30 && (d.min == null || a <= d.min);
        return { n: d.n, k: d.k, lon: d.lon, lat: d.lat, ape: ape, min: ape ? a : d.min };
      }).filter(function (d) { return d.min != null; })
        .sort(function (a, b) { return /Praça Sete/.test(b.n) - /Praça Sete/.test(a.n) || a.min - b.min; });
      var praca = destinos.filter(function (d) { return /Praça Sete/.test(d.n); })[0] || null;
      return { destinos: destinos, praca: praca, linhas: R.linhas.length,
        comoPraca: praca ? (praca.ape ? "a pé até a Praça Sete" : "até a Praça Sete, no pico da manhã") : "" };
    });
  });

  var HOSP = /\bhospital\b|santa casa|complexo hospitalar/i, NAO_HOSP = /\bdia\b|^cl[ií]nica|infantil|maternidade|olhos|oftalm|otorrino|ortoped|coluna|pl[aá]stica|psiq|veterin|ambulat/i;
  F.entorno = uma(function () {
    return fetch("/static/perto/poi.json").then(ok).then(function (P) {
      var pontos = [], cont = {}, perto = {}, saude = null;
      for (var i = 0; i < P.c.length; i++) {
        var x = P.x0 + P.x[i] / 1e5, y = P.y0 + P.y[i] / 1e5, d = dist(x, y), b = P.bordas && P.bordas[i], qx = P.x[i], qy = P.y[i];
        if (b) for (var j = 0; j < b.length; j += 2) {     // praça e parque grande: distância até a beirada (igual à aba)
          qx += b[j]; qy += b[j + 1];
          var bx = P.x0 + qx / 1e5, by = P.y0 + qy / 1e5, db = dist(bx, by);
          if (db < d) { d = db; x = bx; y = by; }
        }
        var cat = P.cats[P.c[i]], min = Math.max(1, Math.ceil(d * 1.25 / 80)), tipo = (P.tipos && P.tipos[P.t[i]]) || "", nome = (P.n && P.n[i]) || "";
        if (!perto[cat] || d < perto[cat].d) perto[cat] = { d: d, min: min };
        /* saúde: posto, UPA ou hospital vêm na frente de clínicas (a mesma escolha da aba Por perto) */
        if (cat === "saude" && (/^Centro de sa/.test(tipo) || /UPA/.test(tipo) || (/^Hospital ou/.test(tipo) && HOSP.test(nome) && !NAO_HOSP.test(nome))) && (!saude || d < saude.d)) saude = { d: d, min: min };
        if (min <= 10) { pontos.push({ ll: [x, y], cat: cat }); cont[cat] = (cont[cat] || 0) + 1; }
      }
      var s = saude || perto.saude;
      return { pontos: pontos, cont: cont, escola: perto.escola ? perto.escola.min : null, saude: s ? s.min : null, praca: perto.praca ? perto.praca.min : null };
    });
  });

  F.mercado = uma(function () {
    var sec = ficha.querySelector(".aba-mercado"), bairro = (sec && sec.dataset.bairro) || F.bairro;
    return fetch("/consulta/mercado?bairro=" + encodeURIComponent(bairro) + "&oficial=" + encodeURIComponent((sec && sec.dataset.oficial) || "")).then(ok).then(function (d) {
      var t = d.tipos || {};
      function r(k) { return t[k] && t[k].bairro && t[k].bairro.r_m2; }
      /* a mesma escolha de tipo da aba Mercado */
      var k = r("terreno") && r("terreno").n >= 10 ? "terreno" : r("apartamento") && r("apartamento").n ? "apartamento" : r("casa") && r("casa").n ? "casa" : "terreno";
      var nomes = { terreno: "de terreno", apartamento: "construído, em apartamento", casa: "construído, em casa" };
      var tipos = ["terreno", "apartamento", "casa"].map(function (x) {
        var v = r(x), b = t[x] && t[x].bairro;
        return { k: x, mediana: v && v.n && !b.poucos_casos ? v.mediana : 0, n: (v && v.n) || 0 };
      });
      var eu = tipos.filter(function (x) { return x.k === k; })[0], anos = [];
      if (eu.mediana) anos = Object.keys(t[k].bairro.por_ano || {}).sort().filter(function (a) { var v = t[k].bairro.por_ano[a]; return v.mediana && v.n >= (t[k].min_n || 5); })
        .map(function (a) { return { a: a, v: t[k].bairro.por_ano[a].mediana, n: t[k].bairro.por_ano[a].n }; });
      return { bairro: bairro, tipo: nomes[k], mediana: eu.mediana, n: eu.n, anos: anos, tipos: tipos };
    });
  });

  /* o número do imóvel nunca vai sozinho para a linha de baixo: desce junto com a última palavra da rua */
  F.tituloHTML = function (rua, numero) {
    if (!numero) return F.esc(rua);
    var i = rua.lastIndexOf(" "), fim = rua.slice(i + 1) + " ";
    return F.esc(rua.slice(0, i + 1)) + '<span class="gab-junto">' + F.esc(fim) + "<em>" + F.esc(numero) + "</em></span>";
  };
  /* zoom máximo em que o lote inteiro cabe em w × h pixels: um lote enorme (campus, parque) não pode sair cortado */
  F.zoomCabe = function (mapa, w, h) {
    try {
      var f = mapa.getSource("ctm").serialize().data.features.filter(function (x) { return x.properties.papel === "lote"; })[0];
      var a = [Infinity, Infinity, -Infinity, -Infinity];
      (function anda(c) { if (typeof c[0] === "number") { a[0] = Math.min(a[0], c[0]); a[1] = Math.min(a[1], c[1]); a[2] = Math.max(a[2], c[0]); a[3] = Math.max(a[3], c[1]); } else c.forEach(anda); })(f.geometry.coordinates);
      var k = Math.cos(a[1] * Math.PI / 180), larg = (a[2] - a[0]) * 111320 * k, alt = (a[3] - a[1]) * 110540;
      return Math.log2(78271.5 * k * Math.min(w * .85 / larg, h * .85 / alt));
    } catch (e) { return Infinity; }
  };
  window.GabEntrada = F;
})();
