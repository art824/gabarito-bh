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
    { k: "mercado", t: "Mercados municipais", um: "Mercado ou feira coberta", cor: "#c2410c", ico: "M4 4h16l1 6a3 3 0 0 1-2 2.8V20H5v-7.200A3 3 0 0 1 3 10zm3 10v4h4v-4z" },
    /* estes três vêm do OpenStreetMap (osm.json, scripts/perto/gerar_osm.py): a Prefeitura não tem */
    { k: "super", t: "Supermercados", um: "Supermercado", cor: "#15803d", ico: "M3 3h2.5l2.2 11h10.8l2.3-8H7l-.4-2zM9 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm8 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" },
    { k: "academia", t: "Academias", um: "Academia", cor: "#1f2937", ico: "M2 10h2V7h3v10H4v-3H2zm6 1h8v2H8zm9-4h3v3h2v4h-2v3h-3z" },
    { k: "bar", t: "Bares", um: "Bar", cor: "#7c2d12", ico: "M3 3h18l-8 9v7h4v2H7v-2h4v-7z" }
  ];
  /* só a ordem em que os tipos aparecem no painel */
  var GRUPOS = [["Compras e saídas", ["super", "mercado", "bar"]], ["Serviços", ["escola", "saude", "social"]], ["Lazer e esporte", ["praca", "academia", "esporte", "cultura"]]];
  /* obras: um cartão por situação, do mesmo jeito dos lugares. s = posição em obras.json > estados */
  var OBRAS = [
    { k: "obra2", s: 2, t: "Em obra", frase: "obras em andamento", cor: "#9a5b00", ico: "M3 21h18v-2H3zM5 17h14l-2-6H7zM9 9h6l-3-6z" },
    { k: "obra3", s: 3, t: "Concluídas", frase: "obras concluídas", cor: "#2f6b3c", ico: "M9 16.2 4.8 12l-2 2L9 20.2 21.2 8l-2-2z" },
    { k: "obra4", s: 4, t: "Concluídas em parte", frase: "obras concluídas em parte", cor: "#556b2f", ico: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2v16a8 8 0 0 1 0-16z" },
    { k: "obra1", s: 1, t: "Sem início informado", frase: "obras sem início informado", cor: "#6b6357", ico: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1.2 10.6L8 15l-.8-1.7 4-2V6h2z" },
    { k: "obra0", s: 0, t: "Situação não verificada", frase: "obras sem situação verificada", cor: "#475569", ico: "M11 17h2v2h-2zM12 3a5 5 0 0 0-5 5h2a3 3 0 1 1 6 0c0 3-4 2.700-4 7h2c0-3 4-3.3 4-7a5 5 0 0 0-5-5z" }
  ];
  var TUDO = CATS.concat(OBRAS);
  function ehObra(k) { return !!k && k.indexOf("obra") === 0; }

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
      if (d <= RAIO) out.push({ id: i, lon: x, lat: y, d: d, min: minutos(d), ano: O.a[i], mes: O.m[i], unid: O.u[i], area: O.q[i], s: O.s[i], estado: O.estados[O.s[i]], end: O.e[i] });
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
  var promessa = null, dados = null, todas = {};
  /* solo: tipo escolhido (só ele no mapa, lista aberta). hov/hi: o que o mouse ou o teclado apontam. sel: lugar escolhido. */
  var solo = null, hov = null, hi = null, sel = null;
  var ativo = false, vez = 0, mapa = null, ouvintes = [], relogio = 0;
  var marca = null, faixa = null, voltaHover = null, espera = 0, calado = null, mexeu = false;
  var TOQUE = window.matchMedia("(pointer: coarse)").matches;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function svg(c) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="' + c.ico + '"/></svg>'; }
  function cat(k) { return TUDO.filter(function (c) { return c.k === k; })[0]; }
  function frase(k) { var c = cat(k); return c.frase || c.t.toLowerCase(); }
  function nomeDe(x) { return x.nome || "Nome: não verificado"; }
  function pe(x) { return fmtDist(x.d) + " · cerca de " + x.min + " min a pé"; }
  var MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function num(n) { return n.toLocaleString("pt-BR"); }
  function quando(o) { return (MESES[o.mes - 1] || "?") + "/" + o.ano; }
  /* a base diz a situação, mas não traz data de conclusão nem previsão: isso fica dito como não verificado */
  function textoObra(o) {
    return [o.estado || "situação não verificada", o.s === 3 ? "" : "previsão de conclusão: não verificada", "aprovada em " + quando(o), o.area ? num(o.area) + " m²" : ""].filter(Boolean).join(" · ");
  }
  function moradias(o) { return o.unid ? num(o.unid) + (o.unid === 1 ? " moradia" : " moradias") : "sem moradias no projeto"; }

  function carregar() {
    if (!promessa) {
      var pega = function (n) { return fetch("/static/perto/" + n).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); };
      promessa = Promise.all([pega("poi.json"), pega("obras.json").catch(function () { return null; }), pega("osm.json").catch(function () { return null; })]).then(function (r) {
        var por = analisa(r[0], LON, LAT), obras = r[1] ? analisaObras(r[1], LON, LAT) : null;
        if (r[2]) { var osm = analisa(r[2], LON, LAT); r[2].cats.forEach(function (k) { por[k] = osm[k]; }); }
        OBRAS.forEach(function (c) {
          por[c.k] = (obras || []).filter(function (o) { return o.s === c.s; }).map(function (o) {
            o.nome = o.end || "Endereço: não verificado"; o.tipo = textoObra(o); return o;
          });
        });
        return (dados = { por: por, baixado: r[0].baixado, osm: r[2] && r[2].baixado, obras: obras, ate: r[1] && r[1].ate });
      });
      promessa.catch(function () { promessa = null; });
    }
    return promessa;
  }

  /* ---------- painel ---------- */
  /* o "i" de cada título: de onde veio e o que não diz (mesma janela da aba A lei) */
  function info(t, ps) { return window.GabaritoI ? window.GabaritoI(t, ps.map(function (p) { return "<p>" + p + "</p>"; }).join("")) : ""; }
  function infoLugares() {
    return info("O que tem por perto", [
      "<b>Os tempos são estimativa</b>, não um caminho calculado: distância em linha reta mais 25%, andando 80 metros por minuto. Morro, muro ou avenida podem aumentar bastante o tempo.",
      "Não verificado: horários, vagas, se atende pelo SUS, qualidade e acesso de cada lugar. A lista traz o que está nas camadas da Prefeitura e pode faltar algo, principalmente serviços particulares. O hospital em destaque é escolhido pelo nome (ficam de fora hospital-dia, clínicas e especialidade única). Em praças e parques grandes, a distância é até a borda desenhada, que pode não ter entrada.",
      (dados.osm ? 'Supermercados, academias e bares vêm do OpenStreetMap, um mapa feito por voluntários: <b>pode estar incompleto</b> e ter lugar que já fechou. © colaboradores do <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, licença ODbL, dados de ' + esc(dados.osm) + "." : "Supermercados, academias e bares: não verificados, os dados não carregaram."),
      'Demais tipos: Prefeitura de Belo Horizonte, <a href="https://bhmap.pbh.gov.br" target="_blank" rel="noopener">BHMap / IDE-BHGeo</a> (CC BY), dados baixados em ' + esc(dados.baixado) + ". Ônibus e metrô ficam na aba Transporte."]);
  }
  function infoObras() {
    return info("Obras novas na vizinhança", [
      "Projetos de edificação aprovados pela Prefeitura de Belo Horizonte desde 2021, a até 15 minutos a pé do lote (distância em linha reta mais 25%, 80 metros por minuto). <b>Aprovação não garante que a obra vai sair.</b>",
      "A situação (em obra, concluída, concluída em parte, sem início informado) é a que consta nos dados. <b>Data de conclusão e previsão de conclusão: não verificadas</b>, a base não traz. A data mostrada é a da aprovação.",
      "Dados até " + esc(dados.ate) + "; a situação pode ter mudado. Fonte: Prefeitura de Belo Horizonte, Dados Abertos (CC BY)."]);
  }
  function cabecalho(i) {
    return '<div class="fsec-cab"><h3>O que tem por perto' + (i || "") + '</h3><span class="fonte mono">Prefeitura de BH · OpenStreetMap</span></div>';
  }
  /* a camada mistura hospital e clínica no mesmo tipo: o destaque de hospital é escolhido pelo nome (mesma regra da aba Transporte) */
  function hospitalGeral(y) {
    var n = y.nome || "";
    return /^Hospital ou/.test(y.tipo) && /\bhospital\b|santa casa|complexo hospitalar/i.test(n) && !/\bdia\b|^cl[ií]nica|infantil|maternidade|olhos|oftalm|otorrino|ortoped|coluna|pl[aá]stica|psiq|veterin|ambulat/i.test(n);
  }
  var EXTRAS = {
    escola: [["Pública", function (y) { return /^(Municipal|Estadual|Federal)/.test(y.tipo); }]],
    saude: [["Posto de saúde", function (y) { return /^Centro de sa/.test(y.tipo); }], ["UPA", function (y) { return /UPA/.test(y.tipo); }], ["Hospital", hospitalGeral]]
  };
  /* destaques da categoria: o mais perto de cada recorte que interessa a um morador */
  function destaques(k, L) {
    return (EXTRAS[k] || []).map(function (e) { return { t: e[0], x: L.filter(e[1])[0] }; }).filter(function (d) { return d.x; });
  }
  /* o número grande do cartão. Em saúde, posto, UPA ou hospital vêm na frente de clínicas e anexos */
  function principal(k, L) {
    if (k !== "saude") return { x: L[0] };
    var d = destaques(k, L).sort(function (a, b) { return a.x.d - b.x.d; })[0];
    return d ? { x: d.x, rotulo: d.t } : { x: L[0] };
  }
  function linha(k, id, titulo, sub, valor, unidade) {
    return '<li><button type="button" data-ir="' + k + ":" + id + '" aria-pressed="false"><span><b>' + esc(titulo) + "</b><small>" + esc(sub) +
      '</small></span><span class="ent-val">' + valor + "<small>" + unidade + "</small></span></button></li>";
  }
  /* os primeiros à vista; o resto abre numa dobra, sem redesenhar */
  function listaDe(k, linhas, rotulo, classe) {
    var ul = function (a) { return '<ul class="' + classe + '">' + a.join("") + "</ul>"; };
    if (linhas.length <= 5) return ul(linhas);
    return ul(linhas.slice(0, 5)) + '<div class="ent-det' + (todas[k] ? " aberta" : "") + '" data-resto="' + k + '"><div>' + ul(linhas.slice(5)) + "</div></div>" +
      '<button type="button" class="ent-mais" data-todas="' + k + '" data-rotulo="' + rotulo + '" aria-expanded="' + !!todas[k] + '">' + (todas[k] ? "Ver menos" : rotulo) + "</button>";
  }
  /* o cartão e a lista que abre embaixo dele: a mesma forma para lugares e para obras */
  function moldura(c, topo, lista) {
    return '<button type="button" class="ent-card" style="--c:' + c.cor + '" data-abre="' + c.k + '" aria-expanded="false" aria-pressed="false">' +
      '<span class="ent-tit"><i>' + svg(c) + "</i>" + c.t + "</span>" + topo + "</button>" +
      '<div class="ent-det" style="--c:' + c.cor + '" data-det="' + c.k + '"><div><div class="ent-det-caixa"><h4>' + c.t + "</h4>" + lista + "</div></div></div>";
  }
  function cartaoObra(c) {
    var L = dados.por[c.k];
    if (!L.length) return "";
    var soma = L.reduce(function (s, o) { return s + o.unid; }, 0), grandes = L.filter(function (o) { return o.unid >= 50; }).length, max = Math.min(40, L.length);
    var topo = '<span class="ent-min">' + num(L.length) + "<u>" + (L.length === 1 ? "obra" : "obras") + "</u></span>" +
      '<span class="ent-nome">' + esc(L[0].nome) + '</span><span class="ent-dist">' + num(soma) + " moradias</span>" +
      (c.s === 3 ? "" : '<span class="ent-extra">Previsão: não verificada</span>');
    var linhas = L.slice(0, max).map(function (o) {
      return linha(c.k, o.id, o.nome, (c.s === 3 ? "" : "Previsão: não verificada · ") + "aprovada em " + quando(o), o.unid ? num(o.unid) : "0", o.unid === 1 ? "moradia" : "moradias");
    });
    var lista = '<p class="ent-contas"><span><b>' + num(soma) + "</b> moradias</span><span><b>" + num(grandes) + "</b> com 50 ou mais</span></p>" +
      listaDe(c.k, linhas, L.length > max ? "Ver as " + max + " maiores" : "Ver as " + max, "ent-obras");
    return moldura(c, topo, lista);
  }
  function cartao(c) {
    var L = dados.por[c.k], n = conta(L), pr = principal(c.k, L), x = pr.x;
    var extras = destaques(c.k, L).filter(function (d) { return d.x !== x; }).map(function (d) { return "<span>" + d.t + " <b>" + d.x.min + " min</b></span>"; }).join("");
    var topo = (!x ? '<span class="ent-nome">Não verificado</span>' :
      '<span class="ent-min">' + x.min + "<u>min a pé</u></span>" + (pr.rotulo ? '<span class="ent-rot">' + pr.rotulo + "</span>" : "") +
      '<span class="ent-nome">' + esc(nomeDe(x)) + '</span><span class="ent-dist">' + fmtDist(x.d) + " · " + (n[1] || "nenhum") + " a até 10 min</span>" + (extras ? '<span class="ent-extra">' + extras + "</span>" : ""));
    var dentro = L.filter(function (y) { return y.min <= 15; }), itens = dentro.length ? dentro : L.slice(0, 1);
    var lista = !L.length ? "" : '<p class="ent-contas">' + MIN.map(function (t, i) { return "<span><b>" + n[i] + "</b> em " + t + " min</span>"; }).join("") + "</p>" +
      (dentro.length ? "" : '<p class="ent-aviso">Nada deste tipo a até 15 minutos. Este é o mais perto:</p>') +
      listaDe(c.k, itens.map(function (y) { return linha(c.k, y.id, nomeDe(y), y.tipo, y.min + " min", fmtDist(y.d)); }), "Ver os " + itens.length, "");
    return moldura(c, topo, lista);
  }
  function blocoObras() {
    var O = dados.obras, tit = function (i) { return '<h4 class="ent-h4">Obras novas na vizinhança' + i + "</h4>"; };
    if (!O) return tit("") + '<p class="ent-aviso">Não verificado: não foi possível carregar os dados de obras agora.</p>';
    if (!O.length) return tit(infoObras()) + '<p class="ent-texto">Nenhum projeto aprovado pela Prefeitura desde 2021 aparece num raio de 15 minutos a pé.</p>';
    return tit(infoObras()) + '<p class="ent-texto">Aprovadas desde 2021, a até 15 minutos a pé. Aprovação não garante que a obra vai sair.</p>' +
      '<div class="ent-grade">' + OBRAS.map(cartaoObra).join("") + "</div>";
  }
  function desenharPainel() {
    painel.innerHTML = '<div class="fsec ent">' + cabecalho(infoLugares()) +
      '<p class="ent-texto">Caminhada até o mais perto de cada tipo (estimativa).</p>' +
      '<div class="ent-estado"><span role="status"></span><button type="button" data-tudo>Mostrar tudo</button></div>' +
      GRUPOS.map(function (g) { return '<h4 class="ent-h4">' + g[0] + '</h4><div class="ent-grade">' + g[1].map(function (k) { return cartao(cat(k)); }).join("") + "</div>"; }).join("") + blocoObras() + "</div>";
    estado();
  }
  /* marca cartões, linhas e a frase do alto; nada é redesenhado, para as transições rodarem */
  function estado() {
    var st = painel.querySelector(".ent-estado");
    if (!st) return;
    st.firstChild.textContent = solo ? "No mapa: só " + frase(solo) + "." :
      TOQUE ? "Toque num tipo para ver só ele no mapa." : "Passe o mouse num tipo para destacar. Clique para ver só ele.";
    st.classList.toggle("filtrando", !!solo);
    painel.querySelectorAll("[data-abre]").forEach(function (b) {
      var k = b.getAttribute("data-abre"), sim = k === solo;
      b.classList.toggle("aberta", sim); b.setAttribute("aria-expanded", sim); b.setAttribute("aria-pressed", sim);
      b.classList.toggle("vendo", !!hi && hi.k === k && !sim);
    });
    painel.querySelectorAll("[data-det]").forEach(function (d) { d.classList.toggle("aberta", d.getAttribute("data-det") === solo); });
    painel.querySelectorAll("[data-ir]").forEach(function (b) {
      var v = b.getAttribute("data-ir");
      b.setAttribute("aria-pressed", !!sel && v === sel.k + ":" + sel.id);
      b.classList.toggle("vendo", !!hi && v === hi.k + ":" + hi.id);
    });
  }
  function abreResto(k, sim) {
    todas[k] = sim;
    var d = painel.querySelector('[data-resto="' + k + '"]'), b = painel.querySelector('[data-todas="' + k + '"]');
    if (!d) return;
    d.classList.toggle("aberta", sim); b.setAttribute("aria-expanded", sim); b.textContent = sim ? "Ver menos" : b.getAttribute("data-rotulo");
  }

  /* ---------- escolher e apontar ---------- */
  /* um tipo por vez; clicar de novo mostra tudo */
  function escolheTipo(k) {
    solo = solo === k ? null : k; sel = null; hov = hi = null; voltaHover = null;
    estado(); pintar(); if (solo) enquadraTipo(solo, 900); else enquadrar(900);
    if (solo && window.gabNoMapa) window.gabNoMapa(cat(solo).t);
  }
  function escolheLugar(k, id, doMapa) {
    var era = sel && sel.k === k && sel.id === id;
    clearTimeout(espera); voltaHover = null; hov = hi = null;
    sel = era ? null : { k: k, id: id };
    if (!era && doMapa) solo = k;
    estado(); pintar();
    var x = sel && acha(k, id);
    if (doMapa) {
      if (!sel) return;
      var b = painel.querySelector('[data-ir="' + k + ":" + id + '"]');
      if (!b) return;
      if (b.closest("[data-resto]")) abreResto(k, true);
      if (window.innerWidth >= 900) setTimeout(function () { if (ativo) b.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 420);   // depois que a lista abriu
    } else if (x) {
      enquadraPontos([x], 1000, 16.4);
      if (window.innerWidth < 900 && !(window.gabNoMapa && window.gabNoMapa(cat(k).t))) mostraMapa();
    } else if (solo) enquadraTipo(solo, 900); else enquadrar(900);
  }
  function mostraTudo() { solo = sel = hov = hi = null; voltaHover = null; estado(); pintar(); enquadrar(900); }
  /* espiada: um instante parado em cima já destaca no mapa */
  function aponta(tipo, lugar) {
    clearTimeout(espera);
    espera = setTimeout(function () {
      if (!ativo || !dados) return;
      hov = tipo; hi = lugar; estado(); pintar();
      if (!mapa) return;
      var alvo = lugar ? [acha(lugar.k, lugar.id)] : tipo ? noMapaDe(tipo) : null;
      if (alvo && alvo[0] && !alvo.some(aVista)) {
        if (!voltaHover) { var c = mapa.getCenter(); voltaHover = { center: [c.lng, c.lat], zoom: mapa.getZoom() }; }
        enquadraPontos(alvo, 700, 16.5);
      } else if (!alvo && voltaHover) {
        mapa.easeTo({ center: voltaHover.center, zoom: voltaHover.zoom, padding: folga(), duration: 700, essential: true }); voltaHover = null;
      }
    }, tipo || lugar ? 110 : 220);
  }
  function apontaEm(alvo) {
    var b = alvo && alvo.closest("[data-ir], [data-abre]");
    if (b && b === calado) return;
    calado = null;
    if (!b) return aponta(null, null);
    var v = b.getAttribute("data-ir");
    if (v) { var p = v.split(":"); return aponta(p[0], { k: p[0], id: +p[1] }); }
    aponta(b.getAttribute("data-abre"), null);
  }
  /* ao abrir a aba, um cartão pode nascer debaixo do mouse parado: a espiada só vale depois que ele se mexe */
  painel.addEventListener("pointermove", function (e) { if (!mexeu && e.pointerType === "mouse" && (e.movementX || e.movementY)) { mexeu = true; apontaEm(e.target); } });
  painel.addEventListener("pointerover", function (e) { if (mexeu && e.pointerType === "mouse") apontaEm(e.target); });
  painel.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") { calado = null; aponta(null, null); } });
  painel.addEventListener("focusin", function (e) { if (e.target.matches(":focus-visible")) apontaEm(e.target); });
  painel.addEventListener("focusout", function (e) { if (!painel.contains(e.relatedTarget)) { calado = null; aponta(null, null); } });
  ficha.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !ativo || !dados || (!sel && !solo)) return;
    calado = e.target.closest("[data-ir], [data-abre]");
    if (sel) escolheLugar(sel.k, sel.id); else mostraTudo();
  });
  painel.addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (!b || !dados) return;
    var k;
    clearTimeout(espera);
    if ((k = b.getAttribute("data-abre"))) { calado = b; escolheTipo(k); }
    else if (b.hasAttribute("data-tudo")) mostraTudo();
    else if ((k = b.getAttribute("data-todas"))) abreResto(k, !todas[k]);
    else if ((k = b.getAttribute("data-ir"))) { calado = b; escolheLugar(k.split(":")[0], +k.split(":")[1]); }
  });

  /* ---------- mapa (ids começam com "mk-" para o mapa.js não repintar na troca de tema) ---------- */
  var CAMADAS = ["mk-ent-anel-borda", "mk-ent-anel", "mk-ent-anel-nome", "mk-ent-lote"], PONTOS = [];
  TUDO.forEach(function (c) { PONTOS.push("mk-ent-pt-" + c.k); CAMADAS.push("mk-ent-halo-" + c.k); });
  CAMADAS = CAMADAS.concat(PONTOS);
  var FONTES = ["mk-ent-aneis", "mk-ent-pontos"];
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
    if (!mapa || !mapa.getLayer("mk-ent-anel")) return;
    var c = corTexto();
    TUDO.forEach(function (k) { mapa.setPaintProperty("mk-ent-pt-" + k.k, "text-color", c.t); mapa.setPaintProperty("mk-ent-pt-" + k.k, "text-halo-color", c.h); });
    mapa.setPaintProperty("mk-ent-anel-nome", "text-color", c.anel); mapa.setPaintProperty("mk-ent-anel-nome", "text-halo-color", c.h);
    mapa.setPaintProperty("mk-ent-anel", "line-color", c.anel); mapa.setPaintProperty("mk-ent-anel-borda", "line-color", c.h);
  }
  /* as camadas se apagam em 0,4 s e só então saem do mapa */
  var apagando = null;
  function limpar() {
    if (!apagando) return;
    var a = apagando, m = a.m; apagando = null; clearTimeout(a.t);
    try {
      CAMADAS.forEach(function (id) { if (m.getLayer(id)) m.removeLayer(id); });
      FONTES.forEach(function (id) { if (m.getSource(id)) m.removeSource(id); });
      TUDO.forEach(function (c) { if (m.hasImage("mk-ent-" + c.k)) m.removeImage("mk-ent-" + c.k); });
    } catch (e) { if (window.console) console.warn("[entorno] saída:", e); }
  }
  function apagar(m) {
    limpar();
    var OPACIDADES = { line: ["line-opacity"], symbol: ["text-opacity", "icon-opacity"], circle: ["circle-opacity", "circle-stroke-opacity"] };
    CAMADAS.forEach(function (id) {
      var c = m.getLayer(id);
      if (c) (OPACIDADES[c.type] || []).forEach(function (p) { m.setPaintProperty(id, p + "-transition", { duration: 400 }); m.setPaintProperty(id, p, 0); });
    });
    apagando = { m: m, t: setTimeout(limpar, 430) };
  }
  function criarCamadas() {
    limpar();   // saída ainda se apagando: termina antes de criar de novo
    if (mapa.getSource("mk-ent-pontos")) return;
    TUDO.forEach(function (c) { if (!mapa.hasImage("mk-ent-" + c.k)) mapa.addImage("mk-ent-" + c.k, desenharPino(c), { pixelRatio: 2 }); });
    mapa.addSource("mk-ent-aneis", { type: "geojson", data: aneis() });
    mapa.addSource("mk-ent-pontos", { type: "geojson", data: fc([]) });
    var fade = { duration: 700 };
    mapa.addLayer({ id: "mk-ent-anel-borda", type: "line", source: "mk-ent-aneis", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-width": 4, "line-opacity": 0, "line-opacity-transition": fade } });
    mapa.addLayer({ id: "mk-ent-anel", type: "line", source: "mk-ent-aneis", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-width": 1.5, "line-dasharray": [3, 2], "line-opacity": 0, "line-opacity-transition": fade } });
    mapa.addLayer({ id: "mk-ent-anel-nome", type: "symbol", source: "mk-ent-aneis", filter: ["has", "t"],
      layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": 11 },
      paint: { "text-halo-width": 2, "text-opacity": 0, "text-opacity-transition": fade } });
    mapa.addLayer({ id: "mk-ent-lote", type: "circle", source: "mk-ent-aneis", filter: ["has", "lote"],
      paint: { "circle-radius": 7, "circle-color": "#b0402c", "circle-stroke-color": "#fff", "circle-stroke-width": 2.5 } });
    /* uma camada por tipo: assim cada um acende e apaga com transição. O halo por baixo é o destaque. */
    TUDO.forEach(function (c) {
      mapa.addLayer({ id: "mk-ent-halo-" + c.k, type: "circle", source: "mk-ent-pontos", filter: ["==", ["get", "k"], c.k],
        paint: { "circle-radius": 17, "circle-color": c.cor, "circle-opacity": 0, "circle-opacity-transition": { duration: 300 } } });
    });
    TUDO.forEach(function (c) {
      mapa.addLayer({ id: "mk-ent-pt-" + c.k, type: "symbol", source: "mk-ent-pontos", filter: ["==", ["get", "k"], c.k],
        layout: { "icon-image": "mk-ent-" + c.k, "icon-size": ["case", ["==", ["get", "p"], 1], 1.05, 0.8], "icon-allow-overlap": true,
          "symbol-sort-key": ["case", ["==", ["get", "p"], 1], 0, 1], "text-field": ["case", ["==", ["get", "p"], 1], ["get", "nome"], ""],
          "text-font": ["Noto Sans Bold"], "text-size": 11.5, "text-anchor": "left", "text-offset": [1.4, 0], "text-max-width": 10, "text-optional": true },
        paint: { "text-halo-width": 2.2, "icon-opacity": 0, "text-opacity": 0, "icon-opacity-transition": fade, "text-opacity-transition": fade } });
    });
    pintarTema();
    ouvirMapa();
  }
  /* os lugares de um tipo que vão para o mapa: os de até 15 min (25 quando todos os tipos aparecem juntos) */
  function noMapaDe(k) {
    if (ehObra(k)) return dados.por[k];
    var L = dados.por[k], dentro = L.filter(function (x) { return x.min <= 15; }).slice(0, k === solo ? 200 : 25);
    var itens = dentro.length ? dentro : L.slice(0, 1), alvo = L.length ? principal(k, L).x : null;
    if (alvo && itens.indexOf(alvo) < 0) itens = itens.concat([alvo]);
    return itens;
  }
  var naFonte = "";
  /* obras só entram na fonte quando são o foco: escondidas, ainda tirariam o lugar dos nomes dos outros pontos */
  function fontePontos() {
    var foco = hov || solo, f = [], chave = solo + "|" + (ehObra(foco) ? foco : "");
    if (chave === naFonte) return;
    naFonte = chave;
    TUDO.forEach(function (c) {
      var obra = ehObra(c.k), L = dados.por[c.k], alvo = L.length && !obra ? principal(c.k, L).x : null;
      if (!obra || c.k === foco) noMapaDe(c.k).forEach(function (x) { f.push(ponto(x.lon, x.lat, { k: c.k, id: x.id, p: x === alvo ? 1 : 0, nome: nomeDe(x) })); });
      mapa.setLayoutProperty("mk-ent-pt-" + c.k, "text-field", solo === c.k ? ["get", "nome"] : ["case", ["==", ["get", "p"], 1], ["get", "nome"], ""]);
    });
    mapa.getSource("mk-ent-pontos").setData(fc(f));
  }
  /* quem está aceso: o apontado vence o escolhido; os outros tipos esmaecem na espiada e somem quando há escolha */
  function pintar() {
    if (!mapa || !dados || !mapa.getSource("mk-ent-pontos")) return;
    fontePontos();
    var foco = hov || solo, lugar = hi || sel;
    TUDO.forEach(function (c) {
      var meu = foco === c.k, op = meu ? 1 : !foco ? (ehObra(c.k) ? 0 : 1) : solo && !hov ? 0 : 0.18;
      mapa.setPaintProperty("mk-ent-pt-" + c.k, "icon-opacity", lugar && meu ? 0.5 : op);
      mapa.setPaintProperty("mk-ent-pt-" + c.k, "text-opacity", lugar || (foco && !meu) ? 0 : 1);
      mapa.setPaintProperty("mk-ent-halo-" + c.k, "circle-opacity", meu && !lugar ? 0.26 : 0);
    });
    destaca(lugar);
    resumo();
  }
  /* o lugar apontado: anel e cartela com nome e tempo */
  var marcado = "";
  function tiraMarca() {
    if (!marca) return;
    var m = marca; marca = null; marcado = "";
    m.getElement().classList.add("sai"); setTimeout(function () { m.remove(); }, 260);
  }
  function destaca(l) {
    var x = l && acha(l.k, l.id), chave = x ? l.k + ":" + l.id : "";
    if (chave === marcado) return;
    tiraMarca();
    if (!x || !window.maplibregl) return;
    var el = document.createElement("div");
    el.className = "ent-eti";
    el.style.setProperty("--c", cat(l.k).cor);
    el.innerHTML = '<span class="ent-anel"></span><div class="ent-cartela">' + "<b>" + esc(nomeDe(x)) + "</b><span>" + esc(x.tipo) + "</span><span><strong>" + (ehObra(l.k) ? moradias(x) + " · " + fmtDist(x.d) : pe(x)) + "</strong></span></div>";
    marca = new window.maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([x.lon, x.lat]).addTo(mapa); marcado = chave;
    vira();
  }
  /* a cartela abre para o lado que tem espaço; refeito quando a câmera para */
  function vira() {
    if (!marca || !mapa) return;
    var f = folga(), p = mapa.project(marca.getLngLat()), w = mapaEl.clientWidth, c = marca.getElement().classList;
    c.toggle("abaixo", p.y < f.top + 140);
    c.toggle("dir", p.x < f.left + 130); c.toggle("esq", p.x >= f.left + 130 && p.x > w - f.right - 150);
  }
  /* celular: o que está filtrado, em cima do mapa, com o botão de desfazer */
  function resumo() {
    if (!faixa) return;
    if (solo) faixa.firstChild.innerHTML = "<b>Só " + esc(frase(solo)) + "</b><span>" + (sel ? esc(nomeDe2(acha(sel.k, sel.id))) : "Mostrar tudo") + "</span>";
    faixa.classList.toggle("ve", !!solo);
  }
  function nomeDe2(x) { return x ? x.nome || "Nome: não verificado" : ""; }
  function perto(ponto2) {
    var caixa = [[ponto2.x - 9, ponto2.y - 9], [ponto2.x + 9, ponto2.y + 9]], melhor = null, dm = 1e9, foco = solo;
    mapa.queryRenderedFeatures(caixa, { layers: PONTOS }).forEach(function (f) {
      var k = f.properties.k;
      if (foco ? k !== foco : ehObra(k)) return;   // o que está apagado não se clica
      var p = mapa.project(f.geometry.coordinates), d = Math.hypot(p.x - ponto2.x, p.y - ponto2.y);
      if (d < dm) { dm = d; melhor = { k: k, id: f.properties.id }; }
    });
    return melhor;
  }
  function ouvirMapa() {
    var antes = "";
    var passa = function (e) {
      if (TOQUE) return;
      var l = perto(e.point), chave = l ? l.k + ":" + l.id : "";
      if (chave === antes) return;
      antes = chave; mapa.getCanvas().style.cursor = l ? "pointer" : "";
      clearTimeout(espera); hov = null; hi = l; estado(); pintar();
    };
    var clique = function (e) { var l = perto(e.point); if (l) escolheLugar(l.k, l.id, true); else if (sel) { sel = null; estado(); pintar(); } };
    var saiu = function () { if (antes) { antes = ""; mapa.getCanvas().style.cursor = ""; hi = null; estado(); pintar(); } };
    [["mousemove", passa], ["click", clique], ["mouseout", saiu], ["moveend", vira]].forEach(function (o) { mapa.on(o[0], o[1]); ouvintes.push(o); });
  }
  function acha(k, id) {
    var L = dados.por[k];
    return L && L.filter(function (x) { return x.id === id; })[0];
  }
  /* parte do mapa que a ficha e a busca não cobrem */
  function folga() {
    var m = mapaEl.getBoundingClientRect(), f = ficha.getBoundingClientRect(), p = { top: 24, bottom: 24, left: 16, right: 16 };
    if (mapaEl.classList.contains("cheio")) return { top: 96, bottom: 120, left: 40, right: 72 };
    if (window.innerWidth < 900) p.left = p.right = 52;   // os botões de zoom ficam na direita
    /* painel ao lado (qualquer lado e largura): a folga é a parte do mapa que ele cobre, lida na tela */
    if (window.innerWidth >= 900 && f.left < m.right && f.right > m.left && f.top - m.top < m.height * 0.3) {
      var lado = f.left + f.width / 2 < m.left + m.width / 2 ? "left" : "right";
      p[lado] = Math.min(Math.round(lado === "left" ? f.right - m.left : m.right - f.left) + 24, Math.round(m.width * .75));
    } else {
      /* no celular a caixa de busca se apaga nesta aba (entorno.css): o mapa inteiro é do desenho */
      p.top = window.innerWidth < 900 ? 24 : (parseFloat(mapaEl.style.getPropertyValue("--faixa-t")) || 0) + 16;
      var busca = document.querySelector(".consulta-topo > .caixa-busca"), bb = busca && busca.getBoundingClientRect();
      if (window.innerWidth >= 900 && bb && bb.height && bb.bottom > m.top && bb.bottom < m.bottom) p.top = Math.round(bb.bottom - m.top) + 12;
      if (f.top < m.bottom && f.top > m.top) p.bottom = Math.round(m.bottom - f.top) + 16;
      if (p.top + p.bottom > m.height - 100) p.bottom = Math.max(16, m.height - 100 - p.top);
    }
    return p;
  }
  function enquadrar(ms) {
    if (!mapa) return;
    var C = window.gabCaixaLote && window.gabCaixaLote();   // lote enorme: o contorno inteiro entra no quadro
    if (C) return enquadraPontos([{ lon: C[0], lat: C[1] }, { lon: C[2], lat: C[3] }], ms, 16.5);
    var p = folga(), W = mapaEl.clientWidth - p.left - p.right, H = mapaEl.clientHeight - p.top - p.bottom;
    var R = 10 * 80 / 1.25;                        // o anel de 10 min enche a área livre; o de 15 passa um pouco
    var z = Math.log2(40075016 * Math.cos(LAT * Math.PI / 180) * Math.max(120, Math.min(W, H)) / (512 * 2.3 * R));
    mapa.setMinZoom(9);
    mapa.easeTo({ center: [LON, LAT], zoom: Math.max(12, Math.min(16.5, z)), pitch: 0, bearing: 0, padding: p, duration: ms, essential: true });
  }
  /* enquadra o lote junto com os lugares pedidos, na parte livre do mapa */
  function enquadraPontos(L, ms, max) {
    if (!mapa) return;
    var w = LON, e = LON, so = LAT, n = LAT;
    L.forEach(function (x) { w = Math.min(w, x.lon); e = Math.max(e, x.lon); so = Math.min(so, x.lat); n = Math.max(n, x.lat); });
    var p = folga(), W = Math.max(120, mapaEl.clientWidth - p.left - p.right - 80), H = Math.max(120, mapaEl.clientHeight - p.top - p.bottom - 90);
    var y = function (lat) { return (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2; };
    var z = Math.min(max, Math.log2(W / (512 * Math.max(1e-7, (e - w) / 360))), Math.log2(H / (512 * Math.max(1e-7, y(so) - y(n)))));
    mapa.setMinZoom(9);
    mapa.easeTo({ center: [(w + e) / 2, (so + n) / 2], zoom: Math.max(11, z), pitch: 0, bearing: 0, padding: p, duration: ms, essential: true });
  }
  function enquadraTipo(k, ms) { var L = noMapaDe(k); if (L.length) enquadraPontos(L, ms, 16.6); }
  function aVista(x) {
    var p = mapa.project([x.lon, x.lat]), f = folga();
    return p.x > f.left && p.x < mapaEl.clientWidth - f.right && p.y > f.top && p.y < mapaEl.clientHeight - f.bottom;
  }
  /* celular: o mapa fica acima da ficha; se ele saiu da tela, volta para a vista */
  function mostraMapa() {
    var r = mapaEl.getBoundingClientRect(), nav = document.querySelector("nav"), topo = nav ? Math.max(0, nav.getBoundingClientRect().bottom) : 0;
    if (r.bottom - topo < r.height * 0.55) window.scrollTo({ top: window.scrollY + r.top - topo, behavior: "smooth" });
  }
  function redimensionou() { clearTimeout(relogio); relogio = setTimeout(function () { if (ativo && !window.gabTrocando) { if (solo) enquadraTipo(solo, 500); else enquadrar(500); } }, 250); }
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
    ativo = true; mexeu = false; solo = sel = hov = hi = null; voltaHover = null; calado = null; naFonte = "";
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
        try { soltarGestos(); criarCamadas(); criarFaixa(); requestAnimationFrame(function () { if (ativo) acender(); }); if (solo) enquadraTipo(solo, 1000); else enquadrar(1000); } catch (e) { if (window.console) console.warn("[entorno] mapa:", e); }
      })();
    }).catch(function () {
      if (!ativo || minha !== vez) return;
      painel.innerHTML = '<div class="fsec ent">' + cabecalho() + '<p class="ent-texto">Não verificado: não foi possível carregar os lugares agora.</p><button type="button" class="botao botao-mini" id="ent-tentar">Tentar de novo</button></div>';
      painel.querySelector("#ent-tentar").onclick = function () { entrar("entorno"); };
    });
    window.addEventListener("resize", aoRedimensionar);
    document.addEventListener("gabarito-tema", depoisDoTema);
  }
  function acender() {
    if (!mapa || !mapa.getLayer("mk-ent-anel")) return;
    [["mk-ent-anel-borda", "line-opacity", .7], ["mk-ent-anel", "line-opacity", .75], ["mk-ent-anel-nome", "text-opacity", 1]].forEach(function (p) { mapa.setPaintProperty(p[0], p[1], p[2]); });
    pintar();
  }
  function criarFaixa() {
    if (faixa) return;
    faixa = document.createElement("button"); faixa.type = "button"; faixa.className = "ent-faixa"; faixa.innerHTML = '<span></span><i aria-hidden="true">\u00d7</i>';
    faixa.style.setProperty("--pe", Math.max(12, mapaEl.getBoundingClientRect().bottom - ficha.getBoundingClientRect().top + 14) + "px");
    faixa.addEventListener("click", function (e) { e.stopPropagation(); if (mapaEl.classList.contains("cheio") && window.GabMapa) window.GabMapa.fechar(); mostraTudo(); });
    mapaEl.appendChild(faixa);
  }
  function depoisDoTema() { setTimeout(pintarTema, 0); }

  function sair(para) {
    ativo = false; vez++;
    clearTimeout(relogio); clearTimeout(espera);
    window.removeEventListener("resize", aoRedimensionar);
    document.removeEventListener("gabarito-tema", depoisDoTema);
    tiraMarca(); if (faixa) { faixa.remove(); faixa = null; }
    var m = mapa;
    if (m) {
      var tinha = !!m.getSource("mk-ent-pontos");
      ouvintes.forEach(function (o) { m.off(o[0], o[1]); }); ouvintes = [];
      m.getCanvas().style.cursor = "";
      for (var g in gestosAntes) if (!gestosAntes[g]) m[g].disable();
      gestosAntes = null;
      var q = window.GabaritoPertoPose;
      if (tinha) apagar(m);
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
  /* entrou ou saiu da tela cheia: reenquadra o que está escolhido */
  var eraCheio = false;
  new MutationObserver(function () {
    var cheio = mapaEl.classList.contains("cheio");
    if (cheio === eraCheio) return;
    eraCheio = cheio;
    clearTimeout(relogio); relogio = setTimeout(function () {
      if (!ativo || !mapa) return;
      mapa.resize();
      var x = sel && acha(sel.k, sel.id);
      if (x) enquadraPontos([x], 700, 16.4); else if (solo) enquadraTipo(solo, 700); else enquadrar(700);
    }, 350);
  }).observe(mapaEl, { attributes: true, attributeFilter: ["class"] });
  var atual = ficha.getAttribute("data-aba") || "lei";
  new MutationObserver(function () {
    var nova = ficha.getAttribute("data-aba") || "lei";
    if (nova === atual) return;
    var antes = atual; atual = nova;
    if (nova === "entorno") entrar(antes); else if (antes === "entorno") sair(nova);
  }).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  if (atual === "entorno") entrar("");
})();
