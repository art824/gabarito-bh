/* Entrada, versão 2B: "quase só mapa". O mapa toma a tela, os assuntos são etiquetas pequenas numa órbita em volta do lote, presas a ele
   por um fio que acompanha o giro da câmera; só um cartão por vez, o do assunto apontado. Só age com .ficha[data-aba="inicio"]; ao sair,
   devolve o mapa e a página como estavam. Nenhum número é inventado: o que não vier da ficha ou dos dados do site fica de fora. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), mapaEl = document.getElementById("mapa-lote");
  if (!ficha || !mapaEl || !window.GabEntrada) return;
  var html = document.documentElement, LAT = +mapaEl.dataset.lat, LON = +mapaEl.dataset.lon;
  var NS = "http://www.w3.org/2000/svg";

  var ICO = {
    lei: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7",
    estudar: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
    transporte: "M8 3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3M5 11h14M8 21l2-4M16 21l-2-4M9 14h.01M15 14h.01",
    entorno: "M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
    levar: "M12 3v12m0 0l-4-4m4 4l4-4M5 20h14",
    mercado: "M4 20V11M10 20V4M16 20v-7M22 20H2"
  };
  var G = window.GabEntrada;
  /* x, y: lugar na órbita (fração dos raios); y > 0 = embaixo do lote */
  var ITENS = [
    { k: "lei", x: -.8, y: -.8 }, { k: "transporte", x: .8, y: -.8 }, { k: "entorno", x: 1, y: .04 },
    { k: "levar", x: .8, y: .88 }, { k: "mercado", x: -.8, y: .88 }, { k: "estudar", x: -1, y: .04 }
  ];
  ITENS.forEach(function (it) { it.t = G.nomes[it.k]; });
  var fatos = {}, el = null, svg = null, etq = {}, fio = {}, luz = null, folha = null, cartao = null, aberto = null, fecha = 0, mexeu = false;
  var ativa = false, saindo = false, relogio = 0, pose = null, lote = null, contorno = null, loteZoom = null, ouvindo = null, agendados = [];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function n0(v) { return Math.round(v).toLocaleString("pt-BR"); }
  function icone(k) { return '<svg class="e7-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICO[k] + '"/></svg>'; }
  function estreito() { return window.innerWidth < 960; }
  function toque() { return window.matchMedia("(hover: none)").matches; }

  /* ---------- os dados de cada balão ---------- */
  function fato(k, num, sub) { fatos[k] = { n: num, s: sub }; preencher(k); }
  function preencher(k) {
    var f = fatos[k];
    if (etq[k]) etq[k].setAttribute("aria-label", nomeDe(k) + (f && f.n ? ": " + f.n + (f.s ? ", " + f.s : "") : ""));
    if (aberto !== k) return;
    if (cartao) { cartao.querySelector(".e7-miolo").innerHTML = miolo(k); medirCartao(cartao, k); }
    else if (folha && folha.classList.contains("on")) folha.querySelector(".e7-miolo").innerHTML = miolo(k);
  }
  function nomeDe(k) { return ITENS.filter(function (i) { return i.k === k; })[0].t; }
  function miolo(k) {   // um número grande e uma linha
    var f = fatos[k];
    if (f === undefined) return '<strong class="e7-num esperando"></strong>';
    return (k === "mercado" ? '<small class="e7-do">Sobre o bairro, não o lote</small>' : "") +
      (f.n ? '<strong class="e7-num">' + esc(f.n) + "</strong>" : "") + (f.s ? '<span class="e7-sub">' + esc(f.s) + "</span>" : "");
  }
  function daFicha() {
    var lei = G.lei(), est = G.estudar(), lev = G.levar();
    fato("lei", "Zona " + lei.n, G.areaTxt ? "terreno de " + G.areaTxt : "");
    fato("estudar", est.n, est.s);
    fato("levar", lev.n, lev.s);
  }
  function doTransporte() {
    G.transporte().then(function (T) {
      var linhas = T.linhas ? T.linhas + (T.linhas === 1 ? " linha" : " linhas") + " a até 6 min a pé" : "";
      if (T.praca) fato("transporte", T.praca.min + " min", T.comoPraca + (linhas ? " · " + linhas : ""));
      else fato("transporte", linhas, "");
    }).catch(function () { fato("transporte", "", ""); });
  }
  function doEntorno() {
    G.entorno().then(function (E) {
      var resto = [[E.saude, "saúde"], [E.praca, "praça"]].filter(function (p) { return p[0] != null; }).map(function (p) { return p[1] + " a " + p[0] + " min"; }).join(" · ");
      fato("entorno", E.escola != null ? "Escola a " + E.escola + " min" : "", resto);
    }).catch(function () { fato("entorno", "", ""); });
  }
  function doMercado() {
    G.mercado().then(function (M) {
      if (M.mediana) fato("mercado", "R$ " + n0(M.mediana) + "/m²", M.bairro + " · m² " + M.tipo + ", mediana do ITBI");
      else fato("mercado", "Não verificado", M.bairro);
    }).catch(function () { fato("mercado", "", G.bairro); });
  }

  /* ---------- a tela ---------- */
  function montar() {
    el = document.createElement("div"); el.className = "e7";
    svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "e7-fios"); svg.setAttribute("aria-hidden", "true");
    luz = novo("path", "e7-luz", 0); luz.setAttribute("pathLength", "1");
    el.appendChild(svg);

    var topo = document.createElement("div"); topo.className = "e7-topo";
    topo.innerHTML = '<h2 class="e7-end">' + G.tituloHTML(G.rua, G.numero) + "</h2>" +
      '<div class="e7-onde">' + (G.bairro ? "<span>" + esc(G.bairro) + "</span>" : "") + '<button type="button" class="e7-outro" aria-expanded="false">Outro lote</button></div>' +
      '<form class="e7-busca" hidden><input type="text" name="q" aria-label="Endereço ou índice cadastral" placeholder="Endereço ou índice" autocomplete="off" enterkeyhint="search"><button type="submit">Consultar</button><button type="button" class="e7-fecha" aria-label="Fechar a busca">×</button></form>' +
      G.avisoHTML("e7-ressalva");
    el.appendChild(topo);
    ligarBusca(topo);

    var nav = document.createElement("div"); nav.className = "e7-orbita"; nav.setAttribute("role", "navigation"); nav.setAttribute("aria-label", "Assuntos do lote");
    ITENS.forEach(function (it, i) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "e7-etq e7-" + it.k; b.style.setProperty("--i", i);
      b.innerHTML = icone(it.k) + "<b>" + esc(it.t) + '</b><i aria-hidden="true">→</i>';
      b.addEventListener("click", function () {
        /* no toque o primeiro toque só mostra; o segundo (ou "Abrir") entra. Na tela estreita o cartão é uma folha embaixo. */
        mexeu = true;
        if (estreito()) return abrirFolha(it.k);
        if (toque() && aberto !== it.k) return mostrar(it.k);
        ir(it.k);
      });
      b.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse" && !estreito()) { mexeu = true; mostrar(it.k); } });
      b.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse" && !estreito()) largar(); });
      b.addEventListener("focus", function () { if (!estreito() && b.matches(":focus-visible")) { mexeu = true; mostrar(it.k); } });
      b.addEventListener("blur", function () { if (!estreito() && !toque()) largar(); });
      etq[it.k] = b; nav.appendChild(b);
      if (it.k !== "mercado") fio[it.k] = [novo("line", "e7-fio", i), novo("circle", "e7-no", i)];   // o mercado é do bairro: não se prende ao lote
    });
    el.appendChild(nav);
    el.insertAdjacentHTML("beforeend", '<p class="e7-dica">' + (estreito() || toque() ? "Toque em um assunto para abrir" : "Escolha um assunto para abrir") + "</p>");

    folha = document.createElement("div"); folha.className = "e7-folha"; folha.setAttribute("role", "dialog"); folha.inert = true;
    el.appendChild(folha);
    document.body.appendChild(el);
    ITENS.forEach(function (it) { preencher(it.k); });
  }
  function novo(tag, classe, i) {
    var n = document.createElementNS(NS, tag); n.setAttribute("class", classe); n.style.setProperty("--i", i);
    if (tag === "line") n.setAttribute("pathLength", "1");
    if (tag === "circle") n.setAttribute("r", "3");
    svg.appendChild(n); return n;
  }
  function noFundo(e) { if (ativa && aberto && !e.target.closest(".e7-etq, .e7-cartao, .e7-folha")) fecharTudo(); }
  document.addEventListener("click", noFundo);
  document.addEventListener("keydown", function (e) { if (ativa && aberto && e.key === "Escape") fecharTudo(); });

  function acender(k) {
    aberto = k;
    Object.keys(etq).forEach(function (x) { etq[x].classList.toggle("aberta", x === k); });
    Object.keys(fio).forEach(function (x) { fio[x].forEach(function (n) { n.classList.toggle("aceso", x === k); }); });
    if (el) el.classList.toggle("com-foco", !!k);
  }
  /* o cartão cresce a partir da própria etiqueta, que fica parada e vira o título dele (embaixo do lote, cresce para cima) */
  function medidas(c, k) {
    var b = etq[k], W = c.firstChild.offsetWidth + 2, H = c.firstChild.offsetHeight + 2, w = b.offsetWidth, h = b.offsetHeight, sobe = c.classList.contains("sobe");
    return { de: { left: b.offsetLeft + "px", top: b.offsetTop + "px", width: w + "px", height: h + "px" },
      ate: { left: b.offsetLeft + "px", top: b.offsetTop - (sobe ? H - h : 0) + "px", width: W + "px", height: H + "px" } };
  }
  function medirCartao(c, k) { var m = medidas(c, k).ate; Object.keys(m).forEach(function (p) { c.style[p] = m[p]; }); }
  function mostrar(k) {
    clearTimeout(fecha);
    if (aberto === k && cartao) return;
    recolher(); acender(k);
    var c = cartao = document.createElement("div"), it = ITENS.filter(function (i) { return i.k === k; })[0];
    c.className = "e7-cartao" + (it.y > .5 ? " sobe" : ""); c.setAttribute("aria-hidden", "true");
    c.innerHTML = '<div class="e7-dentro"><div class="e7-miolo">' + miolo(k) + '</div><span class="e7-abrir">Abrir</span></div>';
    c.addEventListener("pointerenter", function () { clearTimeout(fecha); });
    c.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") largar(); });
    c.addEventListener("click", function () { ir(k); });
    etq[k].parentNode.insertBefore(c, etq[k].parentNode.firstChild);
    medirCartao(c, k);
    var m = medidas(c, k);
    c.animate([m.de, m.ate], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" });
    c.firstChild.animate([{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: 1 }], { duration: 320, easing: "ease" });
  }
  function recolher() {
    var c = cartao, k = aberto; cartao = null;
    if (!c || !etq[k]) return;
    var m = medidas(c, k); c.style.pointerEvents = "none";
    c.firstChild.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
    c.animate([m.ate, m.de], { duration: 220, easing: "cubic-bezier(.4,0,.3,1)", fill: "forwards" }).onfinish = function () { c.remove(); };
  }
  function largar() { clearTimeout(fecha); fecha = setTimeout(fecharTudo, 160); }
  function fecharTudo() { clearTimeout(fecha); recolher(); acender(null); if (folha) { folha.classList.remove("on"); folha.inert = true; } }

  function abrirFolha(k) {
    acender(k);
    folha.setAttribute("aria-label", nomeDe(k));
    folha.innerHTML = '<span class="e7-tit">' + icone(k) + "<b>" + esc(nomeDe(k)) + '</b></span><div class="e7-miolo">' + miolo(k) +
      '</div><span class="e7-folha-bts"><button type="button" class="e7-nao">Voltar</button><button type="button" class="e7-sim">Abrir</button></span>';
    folha.querySelector(".e7-nao").addEventListener("click", fecharTudo);
    folha.querySelector(".e7-sim").addEventListener("click", function () { ir(k); });
    folha.inert = false; folha.classList.add("on");
  }

  function ligarBusca(topo) {
    var bt = topo.querySelector(".e7-outro"), form = topo.querySelector(".e7-busca"), campo = form.querySelector("input");
    function ver(on) { form.hidden = !on; topo.classList.toggle("buscando", on); bt.setAttribute("aria-expanded", on); if (on) campo.focus(); arrumar(); desenharJa(); }
    bt.addEventListener("click", function () { ver(true); });
    form.querySelector(".e7-fecha").addEventListener("click", function () { ver(false); bt.focus(); });
    form.addEventListener("keydown", function (e) { if (e.key === "Escape") { ver(false); bt.focus(); } });
    /* usa o formulário de sempre do site (o aviso de carregamento e o envio são os dele) */
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = campo.value.trim(), f = document.getElementById("form-busca");
      if (!v || !f) return campo.focus();
      var indice = /^\d{3}\s?\d{3}\s?[A-Z]?\s?\d/i.test(v);
      document.getElementById("campo-modo").value = indice ? "indice" : "endereco";
      document.getElementById("campo-endereco").value = indice ? "" : v;
      document.getElementById("campo-indice").value = indice ? v : "";
      if (f.requestSubmit) f.requestSubmit(); else f.submit();
    });
  }

  /* ---------- a órbita e os fios ---------- */
  var o7 = { x: 0, y: 0 };
  function arrumar() {   // põe cada etiqueta no lugar; elas não se mexem com o giro
    if (!el) return;
    var w = el.clientWidth, h = el.clientHeight, topo = el.querySelector(".e7-topo"), av = el.querySelector(".e7-ressalva");
    var fimTopo = topo.offsetTop + topo.offsetHeight, pe = h - 34;
    if (estreito()) {
      var col = Math.min(w * .245, 190), alt = etq.lei.offsetHeight, l3 = pe - alt - 6, l2 = l3 - alt - 12, l1 = fimTopo + 14;
      o7 = { x: w / 2, y: Math.round((l1 + alt + l2) / 2) };
      var ln = { lei: [-1, l1], transporte: [1, l1], estudar: [-1, l2], entorno: [1, l2], mercado: [-1, l3], levar: [1, l3] };
      ITENS.forEach(function (it) { var b = etq[it.k], p = ln[it.k]; b.style.left = Math.round(w / 2 + p[0] * col - b.offsetWidth / 2) + "px"; b.style.top = Math.round(p[1]) + "px"; });
      return;
    }
    o7 = { x: w / 2, y: Math.round(Math.max(h * .54, fimTopo + 182)) };
    var rx = Math.min(w * .36, w / 2 - 240, 620), ry = Math.min(h - 78 - o7.y, h * .4) / .88;
    ITENS.forEach(function (it) {
      var b = etq[it.k], bw = b.offsetWidth, bh = b.offsetHeight, x = o7.x + it.x * rx - bw / 2, y = o7.y + it.y * ry - bh / 2;
      if (av && y < fimTopo + 12 && x < (w + av.offsetWidth) / 2 + 16 && x + bw > (w - av.offsetWidth) / 2 - 16) y = fimTopo + 12;   // nunca em cima da ressalva
      b.style.left = Math.round(x) + "px"; b.style.top = Math.round(y) + "px";
    });
  }
  /* o desenho provisório (antes de o mapa chegar) também fica com o lote no centro da órbita */
  function centrarProvisorio() {
    var ph = mapaEl.querySelector(".mapa-placeholder:not(.saindo)"), l = ph && ph.querySelector('path[stroke-width="2.4"]');
    if (!l || ph.e7x) return;
    var r = l.getBoundingClientRect(), c = mapaEl.getBoundingClientRect(); if (!r.width) return;
    ph.e7x = true; ph.style.transform = "translate(" + Math.round(o7.x - (r.left + r.width / 2 - c.left)) + "px," + Math.round(o7.y - (r.top + r.height / 2 - c.top)) + "px)";
  }
  var pendente = 0, espiar = 0;
  function desenharJa() { if (!pendente && el) pendente = requestAnimationFrame(function () { pendente = 0; desenhar(); }); }
  if (window.MutationObserver) new MutationObserver(function () { if (ativa) { arrumar(); centrarProvisorio(); } }).observe(mapaEl, { childList: true });
  function desenhar() {   // a cada quadro do giro: o pé de cada fio corre pelo contorno do lote
    if (!el || !ativa) return;
    var m = mapa(); if (!m || !lote) return;
    /* o desenho provisório do site ainda por cima do mapa: os fios esperam ele sumir */
    var ph = !el.classList.contains("mapa-ok") && mapaEl.querySelector(".mapa-placeholder");
    if (ph && +getComputedStyle(ph).opacity > .25) { clearTimeout(espiar); espiar = setTimeout(desenharJa, 120); return; }
    /* só com o lote já desenhado no mapa: antes disso a imagem está atrasada em relação à câmera e os fios cairiam fora dele */
    if (!el.classList.contains("mapa-ok")) try { if (!m.getLayer("lote-contorno") || !m.isSourceLoaded("ctm")) return; } catch (e) { return; }
    var c = m.project(lote), P = (contorno || []).map(function (q) { return m.project(q); });
    if (!isFinite(c.x) || Math.abs(c.x - o7.x) > 160 || Math.abs(c.y - o7.y) > 160) return;
    el.classList.add("mapa-ok");
    if (P.length) luz.setAttribute("d", "M" + P.map(function (p) { return p.x.toFixed(1) + " " + p.y.toFixed(1); }).join("L") + "Z");
    Object.keys(fio).forEach(function (k) {
      var some = k === "levar" && estreito();   // na tela estreita ele fica atrás de "Por perto": o fio passaria por baixo da outra etiqueta
      fio[k].forEach(function (n) { n.style.display = some ? "none" : ""; });
      if (some) return;
      var b = etq[k], w = b.offsetWidth / 2, h = b.offsetHeight / 2, bx = b.offsetLeft + w, by = b.offsetTop + h, dx = bx - c.x, dy = by - c.y;
      var t = 0;
      for (var i = 1; i < P.length; i++) {   // onde a reta do centro até a etiqueta cruza o contorno (a mais de fora)
        var a = P[i - 1], ex = P[i].x - a.x, ey = P[i].y - a.y, det = dx * ey - dy * ex; if (Math.abs(det) < 1e-6) continue;
        var ax = a.x - c.x, ay = a.y - c.y, r = (ax * ey - ay * ex) / det, u = (ax * dy - ay * dx) / det;
        if (u >= 0 && u <= 1 && r > t) t = r;
      }
      if (!t) t = 34 / (Math.hypot(dx, dy) || 1);
      t = Math.min(t, .75);
      var s = 1 - Math.min(dx ? w / Math.abs(dx) : 1, dy ? h / Math.abs(dy) : 1), L = fio[k][0], N = fio[k][1];
      L.setAttribute("x1", (c.x + dx * t).toFixed(1)); L.setAttribute("y1", (c.y + dy * t).toFixed(1));
      L.setAttribute("x2", (c.x + dx * s).toFixed(1)); L.setAttribute("y2", (c.y + dy * s).toFixed(1));
      N.setAttribute("cx", (c.x + dx * t).toFixed(1)); N.setAttribute("cy", (c.y + dy * t).toFixed(1));
    });
  }

  /* ---------- o mapa ---------- */
  function mapa() { return window.GabaritoMapa || null; }
  function prontoParaTomar() {   // não interrompe a descida da chegada nem o voo de volta das abas
    return !html.classList.contains("chegando") && !mapaEl.classList.contains("chegada") && !mapaEl.classList.contains("chegada-fim") &&
      !mapaEl.classList.contains("voando") && !window.gabTrocando && !html.classList.contains("lado");
  }
  function enquadrar() {
    var m = mapa(); if (!ativa || saindo || !m) return;
    if (ouvindo !== m) { ouvindo = m; m.on("render", function () { if (ativa) desenhar(); }); }
    if (!pose) { var c = m.getCenter(); pose = { center: [c.lng, c.lat], zoom: m.getZoom(), padding: m.getPadding() }; }
    if (loteZoom === null) loteZoom = pose.zoom + (estreito() ? 0 : 0.35);
    try {
      m.resize();
      arrumar();
      var w = el.clientWidth, h = el.clientHeight, d = 2 * o7.y - h;
      /* lote enorme: afasta até caber no miolo da órbita */
      var vao = estreito() ? Math.max(120, etq.estudar.offsetTop - etq.lei.offsetTop - etq.lei.offsetHeight) : h * .5;
      var cabe = G.zoomCabe(m, w * (estreito() ? 1 : .42), vao);
      if (cabe < 16) { if (pose.min == null) pose.min = m.getMinZoom(); m.setMinZoom(11); }
      m.jumpTo({ center: lote || pose.center, zoom: Math.min(loteZoom, cabe), padding: { top: Math.max(0, d), bottom: Math.max(0, -d), left: 0, right: 0 } });
    } catch (e) {}
    desenharJa();
  }
  function buscarLote() {
    fetch("/consulta/mapa?lat=" + LAT.toFixed(6) + "&lon=" + LON.toFixed(6)).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      var f = (d.features || []).filter(function (x) { return x.properties.papel === "lote"; })[0];
      if (!f) { lote = [LON, LAT]; return enquadrar(); }
      var a = [Infinity, Infinity, -Infinity, -Infinity], g = f.geometry.coordinates;
      contorno = f.geometry.type === "MultiPolygon" ? g.map(function (x) { return x[0]; }).sort(function (x, y) { return y.length - x.length; })[0] : g[0];
      (function anda(c) { if (typeof c[0] === "number") { a[0] = Math.min(a[0], c[0]); a[1] = Math.min(a[1], c[1]); a[2] = Math.max(a[2], c[0]); a[3] = Math.max(a[3], c[1]); } else c.forEach(anda); })(f.geometry.coordinates);
      lote = [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2]; enquadrar();
    }).catch(function () { lote = [LON, LAT]; enquadrar(); });
  }

  /* ---------- entrar e sair ---------- */
  function agendar(fn, ms) { agendados.push(setTimeout(fn, ms)); }
  function limparAgenda() { agendados.forEach(clearTimeout); agendados = []; clearTimeout(relogio); }
  function entrar() {
    if (ativa || (ficha.getAttribute("data-aba") || "inicio") !== "inicio") return;
    clearTimeout(relogio);
    if (!prontoParaTomar()) { relogio = setTimeout(entrar, 120); return; }
    ativa = true; saindo = false;
    var m = mapa();
    pose = null;
    if (m) { var c = m.getCenter(); pose = { center: [c.lng, c.lat], zoom: m.getZoom(), padding: m.getPadding() }; }
    window.scrollTo(0, 0);
    html.classList.add("e7-on");
    montar();
    arrumar(); enquadrar(); desenharJa();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (ativa && !saindo) { arrumar(); desenharJa(); } });
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (el) el.classList.add("visivel"); }); });
    /* o mapa pode chegar depois, ou outra aba ainda estar devolvendo a câmera dela */
    [250, 900, 1800, 3500, 6000].forEach(function (ms) { agendar(function () { enquadrar(); }, ms); });
    comecar(Date.now());
    agendar(function espera() { if (!mapa()) return agendar(espera, 400); if (!ouvindo) enquadrar(); }, 400);
  }
  /* a abertura (1,3 s): o lote acende, os fios saem dele, as etiquetas chegam uma a uma. Espera o mapa desenhar, mas não mais que 2,5 s:
     as portas aparecem mesmo com o mapa atrasado. Uma vez por visita, "A lei" abre sozinha por uns segundos para mostrar como funciona. */
  var demonstrou = false;
  function comecar(t0) {
    if (!el) return;
    centrarProvisorio();
    if (!el.classList.contains("mapa-ok") && Date.now() - t0 < 2500) return agendar(function () { comecar(t0); }, 60);
    el.classList.add("cena");
    if (demonstrou || estreito()) return;
    agendar(function () { if (mexeu || aberto) return; demonstrou = true; mostrar("lei"); agendar(function () { if (!mexeu) fecharTudo(); }, 3600); }, 1900);
  }
  function sair() {
    limparAgenda(); clearTimeout(fecha);
    if (!ativa) return;
    ativa = false; aberto = null;
    if (el) el.remove();
    el = null; etq = {}; fio = {}; folha = cartao = luz = null;
    html.classList.remove("e7-on");
    var m = mapa();
    if (m) try {
      m.resize();
      if (pose && pose.min != null) m.setMinZoom(pose.min);
      if (pose) m.jumpTo({ center: pose.center, zoom: pose.zoom, padding: pose.padding });
      window.dispatchEvent(new Event("resize"));   // mapa.js refaz a margem da faixa com a caixa já no lugar normal
    } catch (e) {}
  }
  /* a câmera se aproxima do lote; a última imagem do mapa fica por cima e se desfaz enquanto a aba entra por baixo */
  function ir(k) {
    var b = ficha.querySelector('.abas [data-aba="' + k + '"]'), m = mapa();
    if (!b || saindo) return;
    saindo = true; limparAgenda(); clearTimeout(fecha);
    el.classList.add("saindo");
    if (m) try { m.easeTo({ center: lote || m.getCenter(), zoom: Math.min(19.4, m.getZoom() + .75), duration: 520, easing: function (t) { return t * t * (3 - 2 * t); }, essential: true }); } catch (e) {}
    setTimeout(function () {
      var foto = null, feito = false;
      function passar() {
        if (feito) return; feito = true;
        saindo = false;
        if (!ativa) { if (foto) foto.remove(); return; }
        sair();                 // primeiro a página volta ao normal, depois a aba: o v2.js mede a caixa do mapa
        b.click();
        if (foto) foto.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(1.05)" }], { duration: 480, easing: "ease-out", fill: "forwards" }).onfinish = function () { foto.remove(); };
      }
      if (!m) return passar();
      m.once("render", function () {   // só dentro deste evento a imagem do mapa ainda está na placa
        if (feito) return;
        try {
          var cv = m.getCanvas(), r = mapaEl.getBoundingClientRect(), esc = Math.min(1, 1600 / cv.width);
          var f = document.createElement("canvas"); f.width = Math.round(cv.width * esc); f.height = Math.round(cv.height * esc);
          f.getContext("2d").drawImage(cv, 0, 0, f.width, f.height);
          f.className = "e7-foto"; f.style.cssText = "left:" + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;height:" + r.height + "px";
          foto = f; document.body.appendChild(f);
        } catch (e) {}
        setTimeout(passar, 0);
      });
      m.triggerRepaint();
      setTimeout(passar, 250);
    }, 500);
  }

  new MutationObserver(function () {
    if ((ficha.getAttribute("data-aba") || "inicio") === "inicio") { clearTimeout(relogio); relogio = setTimeout(entrar, 30); }
    else sair();
  }).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  window.addEventListener("resize", function () {
    if (!ativa || saindo) return;
    clearTimeout(window._e7r); window._e7r = setTimeout(function () { fecharTudo(); loteZoom = null; arrumar(); enquadrar(); desenharJa(); }, 120);
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted && ativa) { sair(); entrar(); } });

  daFicha(); doTransporte(); doEntorno(); doMercado(); buscarLote(); entrar();
})();
