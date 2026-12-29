/* Aba "Por perto" da ficha: escolas, saúde, praças e parques, cultura, esporte, assistência social, mercados e
   obras aprovadas em volta do lote. Dados: /static/perto/poi.json e obras.json (scripts/perto/gerar_poi*.py).
   Só age enquanto .ficha[data-aba="entorno"]; ao sair, tira do mapa tudo o que pôs. */
(function () {
  "use strict";

  /* ---------- contas (sem tela: também rodam no node, para teste) ---------- */
  var MIN = [5, 10, 15];
  var RAIO = 15 * 80 / 1.25;                       // 15 min a pé = 960 m em linha reta
  var CATS = [
    { k: "escola", t: "Escolas", um: "Escola", cor: "#6d28d9", ico: "M12 3 1 9l11 6 9-4.9V17h2V9zM5 13.2v4L12 21l7-3.8v-4L12 17z" },
    { k: "saude", t: "Saúde", um: "Unidade de saúde", cor: "#be185d", ico: "M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5z" },
    { k: "praca", t: "Praças e parques", um: "Praça ou parque", cor: "#8a6414", ico: "M17 12h2L12 2 5 12h2l-3.9 6H10v4h4v-4h7z" },
    { k: "cultura", t: "Cultura", um: "Espaço de cultura", cor: "#1d4ed8", ico: "M12 3 2 8v2h20V8zM4 11h3v7H4zm6.5 0h3v7h-3zM17 11h3v7h-3zM2 19h20v2H2z" },
    { k: "esporte", t: "Quadras e esporte", um: "Espaço de esporte", cor: "#0e7490", ico: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 2.1a8 8 0 0 1 6.9 6.9H13zM11 4.1V11H4.1A8 8 0 0 1 11 4.1zM4.1 13H11v6.9A8 8 0 0 1 4.1 13zm8.9 6.9V13h6.9a8 8 0 0 1-6.9 6.9z" },
    { k: "social", t: "Assistência social", um: "CRAS ou CREAS", cor: "#475569", ico: "M12 21 3.6 12.8a5.2 5.2 0 0 1 7.4-7.4l1 1 1-1a5.2 5.2 0 0 1 7.4 7.4z" },
    { k: "mercado", t: "Mercados municipais", um: "Mercado ou feira coberta", cor: "#c2410c", ico: "M4 4h16l1 6a3 3 0 0 1-2 2.8V20H5v-7.200A3 3 0 0 1 3 10zm3 10v4h4v-4z" }
  ];
  var OBRA = { k: "obra", t: "Obras aprovadas", cor: "#14202c" };

  function dist(a, b, c, d) { return Math.hypot((c - a) * 111320 * Math.cos(b * Math.PI / 180), (d - b) * 110540); }
  function minutos(m) { return Math.max(1, Math.ceil(m * 1.25 / 80)); }   // linha reta x 1,25, a 80 m por minuto
  function fmtDist(m) { return m < 995 ? Math.max(10, Math.round(m / 10) * 10) + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km"; }
  function conta(lista) { return MIN.map(function (t) { return lista.filter(function (x) { return x.min <= t; }).length; }); }

  /* por categoria: todos os lugares, do mais perto ao mais longe. Em praça e parque grande a distância é até a beirada. */
  function analisa(P, lon, lat) {
    var por = {}, i, k;
    CATS.forEach(function (c) { por[c.k] = []; });
    for (i = 0; i < P.c.length; i++) {
      var x = P.x0 + P.x[i] / 1e5, y = P.y0 + P.y[i] / 1e5, d = dist(lon, lat, x, y), b = P.bordas && P.bordas[i];
      if (b) {
        var qx = P.x[i], qy = P.y[i];
        for (k = 0; k < b.length; k += 2) {
          qx += b[k]; qy += b[k + 1];
          var bx = P.x0 + qx / 1e5, by = P.y0 + qy / 1e5, db = dist(lon, lat, bx, by);
          if (db < d) { d = db; x = bx; y = by; }
        }
      }
      var cat = P.cats[P.c[i]];
      if (por[cat]) por[cat].push({ id: i, nome: P.n[i], tipo: P.tipos[P.t[i]], lon: x, lat: y, d: d, min: minutos(d) });
    }
    CATS.forEach(function (c) { por[c.k].sort(function (a, b) { return a.d - b.d; }); });
    return por;
  }
  function analisaObras(O, lon, lat) {
    var out = [], i;
    for (i = 0; i < O.x.length; i++) {
      var x = O.x0 + O.x[i] / 1e5, y = O.y0 + O.y[i] / 1e5, d = dist(lon, lat, x, y);
      if (d <= RAIO) out.push({ id: i, lon: x, lat: y, d: d, min: minutos(d), ano: O.a[i], mes: O.m[i], unid: O.u[i], area: O.q[i], estado: O.estados[O.s[i]], end: O.e[i] });
    }
    return out.sort(function (a, b) { return b.unid - a.unid || b.area - a.area; });
  }

  if (typeof document === "undefined") {
    module.exports = { CATS: CATS, RAIO: RAIO, analisa: analisa, analisaObras: analisaObras, conta: conta, fmtDist: fmtDist, minutos: minutos };
    return;
  }

  /* ---------- tela ---------- */
  var ficha = document.querySelector(".ficha"), mapaEl = document.getElementById("mapa-lote");
  var painel = ficha && ficha.querySelector(".aba-entorno");
  if (!painel || !mapaEl) return;
  var LAT = parseFloat(mapaEl.getAttribute("data-lat")), LON = parseFloat(mapaEl.getAttribute("data-lon"));
  if (!isFinite(LAT) || !isFinite(LON)) return;
  var html = document.documentElement;
  var promessa = null, dados = null, ligado = {}, abertas = {}, todas = {};
  CATS.concat([OBRA]).forEach(function (c) { ligado[c.k] = c.k === "escola" || c.k === "saude" || c.k === "praca"; });
  var ativo = false, vez = 0, mapa = null, popup = null, ouvintes = [], relogio = 0;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function svg(c) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="' + c.ico + '"/></svg>'; }
  function cat(k) { return k === "obra" ? OBRA : CATS.filter(function (c) { return c.k === k; })[0]; }
  function nomeDe(x) { return x.nome || "Nome: não verificado"; }
  function pe(x) { return fmtDist(x.d) + " · cerca de " + x.min + " min a pé"; }
  var MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function num(n) { return n.toLocaleString("pt-BR"); }
  function textoObra(o) {
    return [o.unid ? num(o.unid) + (o.unid === 1 ? " moradia" : " moradias") : "sem moradias no projeto", o.area ? num(o.area) + " m²" : "",
      "aprovada em " + (MESES[o.mes - 1] || "?") + "/" + o.ano, o.estado || "situação não verificada"].filter(Boolean).join(" · ");
  }

  function carregar() {
    if (!promessa) {
      var pega = function (n) { return fetch("/static/perto/" + n).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); };
      promessa = Promise.all([pega("poi.json"), pega("obras.json").catch(function () { return null; })]).then(function (r) {
        return (dados = { por: analisa(r[0], LON, LAT), baixado: r[0].baixado, obras: r[1] ? analisaObras(r[1], LON, LAT) : null, ate: r[1] && r[1].ate });
      });
      promessa.catch(function () { promessa = null; });
    }
    return promessa;
  }

  /* ---------- painel ---------- */
  function cabecalho() {
    return '<div class="fsec-cab"><h3>O que tem por perto</h3><span class="fonte mono">Prefeitura de BH</span></div>';
  }
  /* o que um morador costuma procurar e pode não ser o mais perto: escola pública, posto de saúde, pronto atendimento */
  var EXTRAS = { escola: [["Pública mais perto", /^(Municipal|Estadual|Federal)/]], saude: [["Posto de saúde mais perto", /^Centro de saúde/], ["Pronto atendimento (UPA) mais perto", /UPA/]] };
  function destaques(k, L) {
    return (EXTRAS[k] || []).map(function (e) {
      var x = L.filter(function (y) { return e[1].test(y.tipo); })[0];
      return !x || x === L[0] ? "" : '<span class="ent-extra">' + e[0] + ": <b>" + esc(nomeDe(x)) + "</b>, " + fmtDist(x.d) + " (" + x.min + " min)</span>";
    }).join("");
  }
  function cartao(c) {
    var L = dados.por[c.k], n = conta(L), perto = L[0], aberta = !!abertas[c.k];
    var dentro = L.filter(function (x) { return x.min <= 15; });
    var itens = dentro.length ? dentro : L.slice(0, 1);
    var mostra = todas[c.k] ? itens : itens.slice(0, 6);
    var resumo = !perto ? "<span class=\"ent-nome\">Não verificado</span>" :
      '<span class="ent-nome">' + esc(nomeDe(perto)) + '</span><span class="ent-dist">' + esc(perto.tipo) + " · " + pe(perto) + "</span>" + destaques(c.k, L);
    var contas = '<span class="ent-contas">' + MIN.map(function (t, i) { return "<span><b>" + n[i] + "</b> em " + t + " min</span>"; }).join("") + "</span>";
    var lista = "";
    if (perto) {
      lista = (dentro.length ? "" : '<p class="ent-aviso">Nada deste tipo a até 15 minutos. Este é o mais perto:</p>') +
        "<ul>" + mostra.map(function (x) {
          return '<li><button type="button" data-ir="' + c.k + ":" + x.id + '"><span><b>' + esc(nomeDe(x)) + "</b><small>" + esc(x.tipo) +
            '</small></span><span class="ent-val">' + fmtDist(x.d) + "<small>" + x.min + " min</small></span></button></li>";
        }).join("") + "</ul>" +
        (itens.length > 6 ? '<button type="button" class="ent-mais" data-todas="' + c.k + '">' + (todas[c.k] ? "Ver menos" : "Ver os " + itens.length) + "</button>" : "");
    }
    return '<section class="ent-cat' + (aberta ? " aberta" : "") + '" style="--c:' + c.cor + '" data-cat="' + c.k + '">' +
      '<button type="button" class="ent-topo" data-abre="' + c.k + '" aria-expanded="' + aberta + '"><i>' + svg(c) + "</i><span><small>" + c.t + "</small>" + resumo + contas +
      '</span><em aria-hidden="true"></em></button><div class="ent-dobra"><div>' + lista + "</div></div></section>";
  }
  function blocoObras() {
    var O = dados.obras;
    if (!O) return '<h4 class="ent-h4">Obras novas na vizinhança</h4><p class="ent-aviso">Não verificado: não foi possível carregar os dados de obras agora.</p>';
    var grandes = O.filter(function (o) { return o.unid >= 50; }).length, soma = O.reduce(function (s, o) { return s + o.unid; }, 0);
    var frase = !O.length ? "Nenhum projeto aprovado pela Prefeitura desde 2021 aparece num raio de 15 minutos a pé." :
      "<b>" + num(O.length) + (O.length === 1 ? " obra aprovada" : " obras aprovadas") + "</b> desde 2021 a até 15 minutos a pé, somando " + num(soma) + " moradias" +
      (grandes ? "; " + grandes + " com 50 moradias ou mais" : "") + ".";
    var mostra = todas.obra ? O.slice(0, 40) : O.slice(0, 5);
    return '<h4 class="ent-h4">Obras novas na vizinhança</h4><p class="ent-texto">' + frase + "</p>" +
      (O.length ? '<ul class="ent-obras">' + mostra.map(function (o) {
        return '<li><button type="button" data-ir="obra:' + o.id + '"><span><b>' + esc(o.end || "Endereço: não verificado") + "</b><small>" + esc(textoObra(o)) +
          '</small></span><span class="ent-val">' + fmtDist(o.d) + "<small>" + o.min + " min</small></span></button></li>";
      }).join("") + "</ul>" : "") +
      (O.length > 5 ? '<button type="button" class="ent-mais" data-todas="obra">' + (todas.obra ? "Ver menos" : "Ver as " + Math.min(40, O.length) + " maiores") + "</button>" : "") +
      '<p class="ent-nota">Aprovação do projeto não garante que a obra vai sair. Dados até ' + esc(dados.ate) + "; a situação pode ter mudado.</p>";
  }
  function chips() {
    var L = CATS.concat(dados.obras ? [OBRA] : []);
    return '<p class="ent-rotulo">Mostrar no mapa</p><div class="ent-chips" role="group" aria-label="Mostrar no mapa">' + L.map(function (c) {
      return '<button type="button" data-liga="' + c.k + '" aria-pressed="' + !!ligado[c.k] + '" style="--c:' + c.cor + '"><i class="' + (c.ico ? "" : "bola") + '">' +
        (c.ico ? svg(c) : "") + "</i>" + c.t + "</button>";
    }).join("") + "</div>";
  }
  function desenharPainel() {
    var foco = document.activeElement, sel = null;
    if (foco && painel.contains(foco)) ["data-liga", "data-abre", "data-todas", "data-ir"].forEach(function (a) { if (foco.hasAttribute(a)) sel = "[" + a + '="' + foco.getAttribute(a) + '"]'; });
    painel.innerHTML = '<div class="fsec ent">' + cabecalho() +
      '<p class="ent-texto">O lugar mais perto de cada tipo e quantos há a 5, 10 e 15 minutos de caminhada. Toque num tipo para ver os nomes.</p>' +
      chips() + CATS.map(cartao).join("") + blocoObras() +
      '<div class="ent-fim"><p><b>Os tempos são estimativa</b>, não um caminho calculado: distância em linha reta mais 25%, andando 80 metros por minuto. Morro, muro ou avenida podem aumentar bastante o tempo.</p>' +
      "<p>Não verificado: horários, vagas, se atende pelo SUS, qualidade e acesso de cada lugar. A lista traz o que está nas camadas da Prefeitura e pode faltar algo, principalmente serviços particulares. Em praças e parques grandes, a distância é até a borda desenhada, que pode não ter entrada.</p>" +
      '<p>Fonte: Prefeitura de Belo Horizonte, <a href="https://bhmap.pbh.gov.br" target="_blank" rel="noopener">BHMap / IDE-BHGeo</a> (CC BY), dados baixados em ' + esc(dados.baixado) + ". Ônibus e metrô ficam na aba Transporte.</p></div></div>";
    if (sel) { var el = painel.querySelector(sel); if (el) el.focus({ preventScroll: true }); }
  }

  painel.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b || !dados) return;
    var k;
    if ((k = b.getAttribute("data-liga"))) {
      ligado[k] = !ligado[k]; b.setAttribute("aria-pressed", ligado[k]); fecharPopup(); pintarPontos();
    } else if ((k = b.getAttribute("data-abre"))) {
      abertas[k] = !abertas[k]; b.parentNode.classList.toggle("aberta", abertas[k]); b.setAttribute("aria-expanded", abertas[k]);
      if (abertas[k] && !ligado[k]) { ligado[k] = true; var c = painel.querySelector('[data-liga="' + k + '"]'); if (c) c.setAttribute("aria-pressed", "true"); pintarPontos(); }
    } else if ((k = b.getAttribute("data-todas"))) {
      todas[k] = !todas[k]; desenharPainel();
    } else if ((k = b.getAttribute("data-ir"))) irPara(k.split(":")[0], +k.split(":")[1]);
  });

  /* ---------- mapa (ids começam com "mk-" para o mapa.js não repintar na troca de tema) ---------- */
  var CAMADAS = ["mk-ent-anel-borda", "mk-ent-anel", "mk-ent-anel-nome", "mk-ent-obra", "mk-ent-lote", "mk-ent-pt"];
  var FONTES = ["mk-ent-aneis", "mk-ent-obras", "mk-ent-pontos"];
  function fc(f) { return { type: "FeatureCollection", features: f }; }
  function ponto(lon, lat, props) { return { type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: props }; }
  function aneis() {
    var f = [];
    MIN.forEach(function (t) {
      var r = t * 80 / 1.25, c = [], k;
      for (k = 0; k <= 72; k++) { var a = k / 72 * 2 * Math.PI; c.push([LON + r * Math.sin(a) / (111320 * Math.cos(LAT * Math.PI / 180)), LAT + r * Math.cos(a) / 110540]); }
      f.push({ type: "Feature", geometry: { type: "LineString", coordinates: c }, properties: {} });
      f.push(ponto(LON, LAT + r / 110540, { t: t + " min a pé" }));
    });
    f.push(ponto(LON, LAT, { lote: 1 }));
    return fc(f);
  }
  function desenharPino(c) {
    var R = 2, T = 28, cv = document.createElement("canvas"); cv.width = cv.height = T * R;
    var g = cv.getContext("2d"); g.scale(R, R);
    g.shadowColor = "rgba(15,23,42,.35)"; g.shadowBlur = 3; g.shadowOffsetY = 1;
    g.fillStyle = "#fff"; g.beginPath(); g.arc(T / 2, T / 2, T / 2 - 2, 0, 7); g.fill(); g.shadowColor = "transparent";
    g.fillStyle = c.cor; g.beginPath(); g.arc(T / 2, T / 2, T / 2 - 4, 0, 7); g.fill();
    g.translate(T / 2 - 7, T / 2 - 7); g.scale(14 / 24, 14 / 24); g.fillStyle = "#fff"; g.fill(new Path2D(c.ico));
    return g.canvas.getContext("2d").getImageData(0, 0, T * R, T * R);
  }
  function corTexto() {
    var noite = html.getAttribute("data-tema") === "escuro";
    return { t: noite ? "#f1eee6" : "#14202c", h: noite ? "#141414" : "#ffffff", anel: noite ? "#c9c5ba" : "#3d4a58" };
  }
  function pintarTema() {
    if (!mapa || !mapa.getLayer("mk-ent-pt")) return;
    var c = corTexto();
    mapa.setPaintProperty("mk-ent-pt", "text-color", c.t); mapa.setPaintProperty("mk-ent-pt", "text-halo-color", c.h);
    mapa.setPaintProperty("mk-ent-anel-nome", "text-color", c.anel); mapa.setPaintProperty("mk-ent-anel-nome", "text-halo-color", c.h);
    mapa.setPaintProperty("mk-ent-anel", "line-color", c.anel); mapa.setPaintProperty("mk-ent-anel-borda", "line-color", c.h);
  }
  function criarCamadas() {
    if (mapa.getSource("mk-ent-pontos")) return;
    CATS.forEach(function (c) { if (!mapa.hasImage("mk-ent-" + c.k)) mapa.addImage("mk-ent-" + c.k, desenharPino(c), { pixelRatio: 2 }); });
    mapa.addSource("mk-ent-aneis", { type: "geojson", data: aneis() });
    mapa.addSource("mk-ent-obras", { type: "geojson", data: fc([]) });
    mapa.addSource("mk-ent-pontos", { type: "geojson", data: fc([]) });
    var zero = { duration: 0 }, fade = { duration: 700 };
    mapa.addLayer({ id: "mk-ent-anel-borda", type: "line", source: "mk-ent-aneis", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-width": 4, "line-opacity": 0, "line-opacity-transition": fade } });
    mapa.addLayer({ id: "mk-ent-anel", type: "line", source: "mk-ent-aneis", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-width": 1.5, "line-dasharray": [3, 2], "line-opacity": 0, "line-opacity-transition": fade } });
    mapa.addLayer({ id: "mk-ent-anel-nome", type: "symbol", source: "mk-ent-aneis", filter: ["has", "t"],
      layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": 11 },
      paint: { "text-halo-width": 2, "text-opacity": 0, "text-opacity-transition": fade } });
    mapa.addLayer({ id: "mk-ent-obra", type: "circle", source: "mk-ent-obras",
      paint: { "circle-radius": ["interpolate", ["linear"], ["sqrt", ["get", "u"]], 0, 4, 20, 14], "circle-color": OBRA.cor, "circle-stroke-color": "#fff", "circle-stroke-width": 1.6,
        "circle-opacity": 0, "circle-stroke-opacity": 0, "circle-opacity-transition": fade, "circle-stroke-opacity-transition": fade } });
    mapa.addLayer({ id: "mk-ent-lote", type: "circle", source: "mk-ent-aneis", filter: ["has", "lote"],
      paint: { "circle-radius": 7, "circle-color": "#b0402c", "circle-stroke-color": "#fff", "circle-stroke-width": 2.5 } });
    mapa.addLayer({ id: "mk-ent-pt", type: "symbol", source: "mk-ent-pontos",
      layout: { "icon-image": ["concat", "mk-ent-", ["get", "k"]], "icon-size": ["case", ["==", ["get", "p"], 1], 1.05, 0.75], "icon-allow-overlap": true,
        "symbol-sort-key": ["case", ["==", ["get", "p"], 1], 0, 1], "text-field": ["case", ["==", ["get", "p"], 1], ["get", "nome"], ""],
        "text-font": ["Noto Sans Bold"], "text-size": 11.5, "text-anchor": "left", "text-offset": [1.4, 0], "text-max-width": 10, "text-optional": true },
      paint: { "text-halo-width": 2.2, "icon-opacity": 0, "text-opacity": 0, "icon-opacity-transition": fade, "text-opacity-transition": fade } });
    pintarTema();
    ouvir("mk-ent-pt"); ouvir("mk-ent-obra");
    requestAnimationFrame(function () {
      if (!ativo || !mapa.getLayer("mk-ent-pt")) return;
      [["mk-ent-anel-borda", "line-opacity", .7], ["mk-ent-anel", "line-opacity", .75], ["mk-ent-anel-nome", "text-opacity", 1], ["mk-ent-pt", "icon-opacity", 1], ["mk-ent-pt", "text-opacity", 1],
        ["mk-ent-obra", "circle-opacity", .8], ["mk-ent-obra", "circle-stroke-opacity", 1]].forEach(function (p) { mapa.setPaintProperty(p[0], p[1], p[2]); });
    });
  }
  function pintarPontos() {
    if (!mapa || !dados || !mapa.getSource("mk-ent-pontos")) return;
    var f = [];
    CATS.forEach(function (c) {
      if (!ligado[c.k]) return;
      var L = dados.por[c.k], dentro = L.filter(function (x) { return x.min <= 15; }).slice(0, 25);
      (dentro.length ? dentro : L.slice(0, 1)).forEach(function (x, i) { f.push(ponto(x.lon, x.lat, { k: c.k, id: x.id, p: i ? 0 : 1, nome: nomeDe(x) })); });
    });
    mapa.getSource("mk-ent-pontos").setData(fc(f));
    mapa.getSource("mk-ent-obras").setData(fc(ligado.obra && dados.obras ? dados.obras.map(function (o) { return ponto(o.lon, o.lat, { id: o.id, u: o.unid }); }) : []));
  }
  function ouvir(camada) {
    var clique = function (e) { var p = e.features && e.features[0] && e.features[0].properties; if (p) abrirPopup(p.k || "obra", p.id); };
    var entra = function () { mapa.getCanvas().style.cursor = "pointer"; }, sai = function () { mapa.getCanvas().style.cursor = ""; };
    [["click", clique], ["mouseenter", entra], ["mouseleave", sai]].forEach(function (o) { mapa.on(o[0], camada, o[1]); ouvintes.push([o[0], camada, o[1]]); });
  }
  function acha(k, id) {
    var L = k === "obra" ? dados.obras : dados.por[k];
    return L && L.filter(function (x) { return x.id === id; })[0];
  }
  function fecharPopup() { if (popup) { popup.remove(); popup = null; } }
  function abrirPopup(k, id) {
    var x = acha(k, id);
    if (!x || !mapa || !window.maplibregl) return;
    fecharPopup();
    var corpo = k === "obra" ? "<b>" + esc(x.end || "Endereço: não verificado") + "</b><span>" + esc(textoObra(x)) + "</span>" :
      "<b>" + esc(nomeDe(x)) + "</b><span>" + esc(x.tipo) + "</span>";
    popup = new window.maplibregl.Popup({ offset: 16, closeButton: false, className: "ent-popup", maxWidth: "240px", focusAfterOpen: false })
      .setLngLat([x.lon, x.lat]).setHTML(corpo + "<span>" + pe(x) + "</span>").addTo(mapa);
  }
  /* parte do mapa que a ficha e a busca não cobrem */
  function folga() {
    var m = mapaEl.getBoundingClientRect(), f = ficha.getBoundingClientRect(), p = { top: 24, bottom: 24, left: 16, right: 16 };
    if (window.innerWidth >= 900 && f.right < m.left + m.width * .75 && f.right > m.left) p.left = Math.round(f.right - m.left) + 24;
    else {
      p.top = (parseFloat(mapaEl.style.getPropertyValue("--faixa-t")) || 0) + 16;
      var busca = document.querySelector(".consulta-topo > .caixa-busca"), bb = busca && busca.getBoundingClientRect();
      if (bb && bb.height && bb.bottom > m.top && bb.bottom < m.bottom) p.top = Math.round(bb.bottom - m.top) + 12;
      if (f.top < m.bottom && f.top > m.top) p.bottom = Math.round(m.bottom - f.top) + 16;
      if (p.top + p.bottom > m.height - 100) p.bottom = Math.max(16, m.height - 100 - p.top);
    }
    return p;
  }
  function enquadrar(ms) {
    if (!mapa) return;
    var p = folga(), W = mapaEl.clientWidth - p.left - p.right, H = mapaEl.clientHeight - p.top - p.bottom;
    var R = 10 * 80 / 1.25;                        // o anel de 10 min enche a área livre; o de 15 passa um pouco
    var z = Math.log2(40075016 * Math.cos(LAT * Math.PI / 180) * Math.max(120, Math.min(W, H)) / (512 * 2.3 * R));
    mapa.setMinZoom(9);
    mapa.easeTo({ center: [LON, LAT], zoom: Math.max(12, Math.min(16.5, z)), pitch: 0, bearing: 0, padding: p, duration: ms, essential: true });
  }
  function irPara(k, id) {
    var x = acha(k, id);
    if (!x || !mapa) return;
    if (!ligado[k]) { ligado[k] = true; var c = painel.querySelector('[data-liga="' + k + '"]'); if (c) c.setAttribute("aria-pressed", "true"); pintarPontos(); }
    if (window.innerWidth < 900) window.scrollTo({ top: 0, behavior: "smooth" });
    mapa.easeTo({ center: [x.lon, x.lat], zoom: 16.6, pitch: 0, padding: folga(), duration: 1100, essential: true });
    abrirPopup(k, id);
  }
  function redimensionou() { clearTimeout(relogio); relogio = setTimeout(function () { if (ativo && !window.gabTrocando) enquadrar(500); }, 250); }
  var largura = window.innerWidth;
  function aoRedimensionar() { if (window.innerWidth !== largura) { largura = window.innerWidth; redimensionou(); } }   // a barra do celular muda só a altura

  function pose(m) {
    var c = m.getCenter(), p = m.getPadding();
    return { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), padding: { top: p.top, bottom: p.bottom, left: p.left, right: p.right }, minZoom: m.getMinZoom() };
  }

  function daLei(a) { return a === "lei" || a === "inicio" || a === ""; }
  /* como no Transporte: aqui o mapa é para explorar. No toque, um dedo continua rolando a página. */
  var GESTOS = ["dragPan", "touchZoomRotate", "scrollZoom", "doubleClickZoom"], gestosAntes = null;
  function soltarGestos() {
    if (gestosAntes) return;
    var toque = window.matchMedia("(pointer: coarse)").matches;
    gestosAntes = {};
    GESTOS.forEach(function (g) { if (mapa[g]) { gestosAntes[g] = mapa[g].isEnabled(); if (!(toque && g === "dragPan")) mapa[g].enable(); } });
  }
  function entrar(de) {
    ativo = true;
    var minha = ++vez, inicio = Date.now();
    /* guarda a câmera antes de a caixa do mapa começar a mudar de lugar */
    mapa = window.GabaritoMapa || null;
    /* window.GabaritoPertoPose é a câmera da lei, a mesma combinada com a aba Transporte */
    if (daLei(de) && mapa && !html.classList.contains("chegando") && !mapa.isMoving()) window.GabaritoPertoPose = pose(mapa);
    if (!dados) painel.innerHTML = '<div class="fsec ent">' + cabecalho() + '<p class="ent-texto" role="status">Procurando o que tem perto do lote…</p></div>';
    carregar().then(function () {
      if (!ativo || minha !== vez) return;
      desenharPainel();
      var espera = de === "mercado" || de === "levar" ? 1300 : 0;   // o palco termina de devolver a câmera
      (function noMapa() {
        if (!ativo || minha !== vez) return;
        mapa = window.GabaritoMapa || null;
        if (!mapa || window.gabTrocando || html.classList.contains("chegando") || mapaEl.classList.contains("voando") || Date.now() - inicio < espera) {
          if (Date.now() - inicio < 90000) setTimeout(noMapa, 150);
          return;
        }
        if (!window.GabaritoPertoPose) window.GabaritoPertoPose = pose(mapa);
        try { soltarGestos(); criarCamadas(); pintarPontos(); enquadrar(1000); } catch (e) { if (window.console) console.warn("[entorno] mapa:", e); }
      })();
    }).catch(function () {
      if (!ativo || minha !== vez) return;
      painel.innerHTML = '<div class="fsec ent">' + cabecalho() + '<p class="ent-texto">Não verificado: não foi possível carregar os lugares agora.</p><button type="button" class="botao botao-mini" id="ent-tentar">Tentar de novo</button></div>';
      painel.querySelector("#ent-tentar").onclick = function () { entrar("entorno"); };
    });
    window.addEventListener("resize", aoRedimensionar);
    document.addEventListener("gabarito-tema", depoisDoTema);
  }
  function depoisDoTema() { setTimeout(pintarTema, 0); }

  function sair(para) {
    ativo = false; vez++;
    clearTimeout(relogio);
    window.removeEventListener("resize", aoRedimensionar);
    document.removeEventListener("gabarito-tema", depoisDoTema);
    fecharPopup();
    var m = mapa;
    if (m) {
      var tinha = !!m.getSource("mk-ent-pontos");
      ouvintes.forEach(function (o) { m.off(o[0], o[1], o[2]); }); ouvintes = [];
      m.getCanvas().style.cursor = "";
      for (var g in gestosAntes) if (!gestosAntes[g]) m[g].disable();
      gestosAntes = null;
      var q = window.GabaritoPertoPose;
      CAMADAS.forEach(function (id) { if (m.getLayer(id)) m.removeLayer(id); });
      FONTES.forEach(function (id) { if (m.getSource(id)) m.removeSource(id); });
      CATS.forEach(function (c) { if (m.hasImage("mk-ent-" + c.k)) m.removeImage("mk-ent-" + c.k); });
      if (daLei(para)) {
        var minha = vez, t0 = Date.now();
        window.gabPoseLei = null;
        if (q && tinha) (function voltar() {
          if (minha !== vez) return;
          if ((window.gabTrocando || mapaEl.classList.contains("voando")) && Date.now() - t0 < 4000) return void setTimeout(voltar, 100);
          m.once("moveend", function () { if (minha === vez) m.setMinZoom(q.minZoom); });
          m.easeTo({ center: q.center, zoom: q.zoom, pitch: q.pitch, bearing: q.bearing, padding: q.padding, duration: 900, essential: true });
        })();
      } else if (q && para !== "transporte") window.gabPoseLei = q;   // Mercado, Estudos e Baixar voltam para a câmera da lei, não para a daqui
    }
  }

  document.querySelectorAll('[data-aba="entorno"], [data-ir-aba="entorno"]').forEach(function (b) {
    ["pointerenter", "pointerdown", "focus"].forEach(function (ev) { b.addEventListener(ev, function () { carregar().catch(function () {}); }); });
  });
  var atual = ficha.getAttribute("data-aba") || "lei";
  new MutationObserver(function () {
    var nova = ficha.getAttribute("data-aba") || "lei";
    if (nova === atual) return;
    var antes = atual; atual = nova;
    if (nova === "entorno") entrar(antes); else if (antes === "entorno") sair(nova);
  }).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  if (atual === "entorno") entrar("");
})();
