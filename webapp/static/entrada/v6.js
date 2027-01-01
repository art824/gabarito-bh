/* Entrada, versão 2A: "prancha viva". A composição é a da versão 2; aqui cada assunto acende no próprio mapa quando o mouse passa no balão. "em volta do lote". O mapa cobre a tela, o lote fica no meio e cada assunto é um balão preso a ele por um
   traço, já com um dado do próprio lote. Só age com .ficha[data-aba="inicio"]; ao sair, devolve o mapa e a página como estavam.
   Nenhum número é inventado: o que não vier da ficha ou dos dados do site fica de fora. */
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
  /* c = a legenda curta em repouso; o texto completo do número (d) só abre com o mouse em cima */
  var ITENS = [
    { k: "lei", d: "O que pode construir, com a fonte de cada regra." },
    { k: "estudar", d: "Quantos andares cabem, onde bate sol e de onde vem o vento." },
    { k: "transporte", d: "Pontos de ônibus, linhas e metrô perto do lote." },
    { k: "entorno", d: "Escolas, saúde, praças e obras aprovadas, a pé." },
    { k: "levar", d: "" },
    { k: "mercado", d: "Quanto a Prefeitura considerou por m² nas compras da região. Não é o preço do lote." }
  ];
  ITENS.forEach(function (it) { it.t = G.nomes[it.k]; });
  ITENS[4].d = G.levar().l;
  var fatos = {}, el = null, svg = null, balao = {}, traco = {}, anel = null, folha = null, aberto = null;
  var ativa = false, saindo = false, relogio = 0, pose = null, repouso = null, palco = null, relTema = 0, lote = null, loteGeo = null, loteZoom = null, ouvindo = null, agendados = [];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function n0(v) { return Math.round(v).toLocaleString("pt-BR"); }
  function icone(k) { return '<svg class="e6-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICO[k] + '"/></svg>'; }
  function metros(x, y) { return Math.hypot((x - LON) * 111320 * Math.cos(LAT * Math.PI / 180), (y - LAT) * 110540); }
  function aPe(m) { return Math.max(1, Math.ceil(m * 1.25 / 80)); }
  function noEstreito() { return window.innerWidth < 760; }
  function toque() { return window.matchMedia("(hover: none)").matches; }

  /* ---------- os dados de cada balão ---------- */
  function fato(k, num, curto, sub) { fatos[k] = { n: num, c: curto, s: sub }; preencher(k); }
  function preencher(k) {
    var b = balao[k]; if (!b) return;
    var f = fatos[k], n = b.querySelector(".e6-num"), c = b.querySelector(".e6-curto"), s = b.querySelector(".e6-sub");
    b.classList.toggle("esperando", f === undefined);
    n.textContent = f && f.n || ""; c.textContent = f && f.c || ""; s.textContent = f && f.s || "";
    n.hidden = f !== undefined && !(f && f.n); c.hidden = !(f && f.c); s.hidden = !(f && f.s);
    desenharJa();
  }
  function daFicha() {
    var lei = G.lei(), est = G.estudar(), lev = G.levar();
    var ca = G.caB && G.caM ? "Coeficiente " + G.caB + " sem pagar, até " + G.caM + " pago." : "";
    fato("lei", "Zona " + lei.n, G.areaTxt ? "terreno de " + G.areaTxt : "", ca);
    fato("estudar", est.n, est.s, "");
    fato("levar", lev.n, lev.s, "");
  }
  function doTransporte() {
    G.transporte().then(function (T) {
      var linhas = T.linhas ? T.linhas + (T.linhas === 1 ? " linha" : " linhas") + " a até 6 min a pé" : "";
      if (T.praca) fato("transporte", T.praca.min + " min", T.comoPraca, linhas ? linhas + "." : "");
      else fato("transporte", linhas, "", "");
    }).catch(function () { fato("transporte", "", "", ""); });
  }
  function doEntorno() {
    G.entorno().then(function (E) {
      var resto = [[E.saude, "saúde"], [E.praca, "praça"]].filter(function (p) { return p[0] != null; }).map(function (p) { return p[1] + " a " + p[0] + " min"; }).join(" · ");
      fato("entorno", E.escola != null ? "Escola a " + E.escola + " min" : "", resto, "");
    }).catch(function () { fato("entorno", "", "", ""); });
  }
  function doMercado() {
    G.mercado().then(function (M) {
      if (M.mediana) fato("mercado", "R$ " + n0(M.mediana) + "/m²", M.tipo + ", no bairro", M.bairro + ": mediana do ITBI em " + n0(M.n) + " compras.");
      else fato("mercado", "Não verificado", M.bairro, "");
    }).catch(function () { fato("mercado", "", G.bairro, ""); });
  }

  /* ---------- a tela ---------- */
  function montar() {
    el = document.createElement("div"); el.className = "e6";
    svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "e6-tracos"); svg.setAttribute("aria-hidden", "true");
    el.appendChild(svg);
    el.appendChild(palco = document.createElement("div")); palco.className = "e6-palco"; palco.setAttribute("aria-hidden", "true");
    anel = document.createElement("div"); anel.className = "e6-anel"; anel.setAttribute("aria-hidden", "true"); el.appendChild(anel);

    var topo = document.createElement("div"); topo.className = "e6-topo";
    var end = mapaEl.getAttribute("data-endereco") || "", meta = document.getElementById("ficha-meta"), bairro = meta && meta.dataset.bairro;
    topo.innerHTML = '<h2 class="e6-end"><small>Seu lote</small><span>' + esc(end || "Ponto pesquisado") + (bairro ? " · " + esc(bairro) : "") + '</span></h2>' +
      '<button type="button" class="e6-outro" aria-expanded="false">Outro lote</button>' +
      '<form class="e6-busca" hidden><input type="text" name="q" aria-label="Endereço ou índice cadastral" placeholder="Endereço ou índice cadastral" autocomplete="off" enterkeyhint="search"><button type="submit">Consultar</button><button type="button" class="e6-fecha" aria-label="Fechar a busca">×</button></form>';
    el.appendChild(topo);
    ligarBusca(topo);
    el.insertAdjacentHTML("beforeend", G.avisoHTML("e6-ressalva"));

    var nav = document.createElement("div"); nav.className = "e6-baloes";
    ITENS.forEach(function (it, i) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "e6-balao e6-" + it.k; b.style.setProperty("--i", i);
      b.innerHTML = '<span class="e6-tit">' + icone(it.k) + "<b>" + esc(it.t) + '</b></span><strong class="e6-num"></strong><span class="e6-curto"></span>' +
        '<span class="e6-mais"><span><span class="e6-sub"></span><em>' + esc(it.d) + '</em><i>Abrir →</i></span></span>';
      b.addEventListener("click", function (e) {
        /* no toque o primeiro toque só mostra; o segundo (ou "Abrir") entra. No celular a descrição vem numa folha embaixo. */
        if (noEstreito()) return abrirFolha(it);
        if (toque() && !b.classList.contains("aberto")) { marcar(it.k); e.preventDefault(); return; }
        ir(it.k);
      });
      b.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse" && !noEstreito() && !saindo) marcar(it.k); });
      b.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse" && aberto === it.k) marcar(null); });
      b.addEventListener("focus", function () { if (!noEstreito() && b.matches(":focus-visible")) marcar(it.k); });
      b.addEventListener("blur", function () { if (aberto === it.k && !toque()) marcar(null); });
      balao[it.k] = b; nav.appendChild(b);
      if (it.k !== "mercado") {
        var p = document.createElementNS(NS, "path"); p.setAttribute("class", "e6-traco"); p.setAttribute("pathLength", "1"); p.style.setProperty("--i", i);
        var c = document.createElementNS(NS, "circle"); c.setAttribute("class", "e6-ponta"); c.setAttribute("r", "3.5"); c.style.setProperty("--i", i);
        svg.appendChild(p); svg.appendChild(c); traco[it.k] = [p, c];
      }
    });
    el.appendChild(nav);

    folha = document.createElement("div"); folha.className = "e6-folha"; folha.setAttribute("role", "dialog"); folha.inert = true;
    el.appendChild(folha);
    el.addEventListener("click", function (e) { if (!e.target.closest(".e6-balao, .e6-folha")) { marcar(null); fecharFolha(); } });
    el.addEventListener("keydown", function (e) { if (e.key === "Escape") { marcar(null); fecharFolha(); } });
    document.body.appendChild(el);
    ITENS.forEach(function (it) { preencher(it.k); });
  }

  function marcar(k) {
    aberto = k;
    if (k && !primeira) { primeira = true; viabilidade().catch(function () {}); }   // o cálculo dos andares demora alguns segundos: sai no primeiro balão tocado
    Object.keys(balao).forEach(function (x) { balao[x].classList.toggle("aberto", x === k); });
    Object.keys(traco).forEach(function (x) { traco[x].forEach(function (e) { e.classList.toggle("aceso", x === k); }); });
    if (el) el.classList.toggle("com-tema", !!k);
    /* espera curta: atravessar um balão não mexe no mapa, e ir de um ao outro não passa pelo repouso */
    clearTimeout(relTema);
    relTema = setTimeout(function () { trocarTema(k); }, k ? 140 : 260);
  }
  function abrirFolha(it) {
    marcar(it.k);
    var f = fatos[it.k] || {};
    folha.setAttribute("aria-label", it.t);
    folha.innerHTML = '<span class="e6-tit">' + icone(it.k) + "<b>" + esc(it.t) + "</b></span>" +
      (f.n ? '<strong class="e6-num">' + esc(f.n) + "</strong>" : "") + (f.c ? '<span class="e6-curto">' + esc(f.c) + "</span>" : "") + (f.s ? '<span class="e6-sub">' + esc(f.s) + "</span>" : "") +
      "<em>" + esc(it.d) + '</em><span class="e6-folha-bts"><button type="button" class="e6-nao">Voltar</button><button type="button" class="e6-sim">Abrir →</button></span>';
    folha.querySelector(".e6-nao").addEventListener("click", function () { marcar(null); fecharFolha(); });
    folha.querySelector(".e6-sim").addEventListener("click", function () { ir(it.k); });
    folha.inert = false; folha.classList.add("on");
  }
  function fecharFolha() { if (folha) { folha.classList.remove("on"); folha.inert = true; } }

  function ligarBusca(topo) {
    var bt = topo.querySelector(".e6-outro"), form = topo.querySelector(".e6-busca"), campo = form.querySelector("input");
    function ver(on) { form.hidden = !on; topo.classList.toggle("buscando", on); bt.setAttribute("aria-expanded", on); if (on) campo.focus(); }
    bt.addEventListener("click", function () { ver(true); });
    form.querySelector(".e6-fecha").addEventListener("click", function () { ver(false); bt.focus(); });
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

  /* ---------- lugares e traços ---------- */
  function caixa() { return { w: el.clientWidth, h: el.clientHeight }; }
  function centro() {   // onde o lote deve ficar, em pixels da área do mapa
    var c = caixa();
    if (!noEstreito()) return { x: c.w / 2, y: Math.round(c.h * 0.45) };
    var cima = balao.lei.offsetTop + balao.lei.offsetHeight, baixo = balao.transporte.offsetTop;
    return { x: c.w / 2, y: Math.round((cima + baixo) / 2) };
  }
  var pendente = 0;
  function desenharJa() { if (!pendente && el) pendente = requestAnimationFrame(function () { pendente = 0; desenhar(); }); }
  function desenhar() {
    if (!el || !ativa) return;
    var m = mapa(), o = centro();
    if (m && lote) { var p = m.project(lote); if (isFinite(p.x) && (tema || voltando || Math.abs(p.x - o.x) < 140 && Math.abs(p.y - o.y) < 140)) o = { x: p.x, y: p.y }; }
    anel.style.left = o.x + "px"; anel.style.top = o.y + "px";
    /* anel e traços só com o mapa desenhado: antes disso a imagem está atrasada em relação à câmera e eles caem fora do lote */
    if (m && m.isStyleLoaded()) el.classList.add("mapa-ok");
    Rv += ((tema ? 0 : noEstreito() ? 40 : 58) - Rv) * .16;   // com assunto aceso o traço sai do próprio lote
    var R = tema || voltando ? Rv : (Rv = noEstreito() ? 40 : 58);
    Object.keys(traco).forEach(function (k) {
      var b = balao[k], l = b.offsetLeft, t = b.offsetTop, w = b.offsetWidth, h = b.offsetHeight, x, y, d;
      /* o traço sai do anel do lote e chega na beirada do balão que olha para ele; no fim um trecho reto, como em prancha */
      if (noEstreito()) { x = l + w / 2; y = t < o.y ? t + h : t; }
      else { x = l + w / 2 < o.x ? l + w : l; y = t + Math.min(h / 2, 46); }
      var dx = x - o.x, dy = y - o.y, n = Math.hypot(dx, dy) || 1, ax = o.x + dx / n * R, ay = o.y + dy / n * R;
      if (noEstreito()) d = k === "levar" ? "" : "M" + ax + " " + ay + "L" + x + " " + (y + (t < o.y ? 18 : -18)) + "L" + x + " " + y;   // no celular "Baixar" fica embaixo dos outros dois: o traço passaria por eles
      else d = "M" + ax + " " + ay + "L" + (x + (dx < 0 ? 40 : -40)) + " " + y + "L" + x + " " + y;
      traco[k][0].setAttribute("d", d);
      traco[k][1].setAttribute("cx", x); traco[k][1].setAttribute("cy", y);
      traco[k][1].style.display = d ? "" : "none";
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
    if (tema || voltando) return;   // um assunto aceso manda na câmera
    if (ouvindo !== m) { ouvindo = m; m.on("moveend", function () { if (ativa) desenharJa(); }); m.on("idle", function () { if (ativa && el && !el.classList.contains("mapa-ok")) desenharJa(); }); }
    if (!pose) { var c = m.getCenter(); pose = { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), min: null, padding: m.getPadding() }; }
    if (loteZoom === null) loteZoom = pose.zoom + (noEstreito() ? 0 : 0.35);
    try {
      m.resize();
      var o = centro(), h = caixa().h, d = 2 * o.y - h;
      /* lote enorme: afasta até caber no miolo entre os balões */
      var miolo = noEstreito() ? Math.max(120, balao.transporte.offsetTop - balao.lei.offsetTop - balao.lei.offsetHeight) : h * .55;
      var cabe = G.zoomCabe(m, caixa().w * (noEstreito() ? 1 : .5), miolo);
      if (cabe < 16) { if (pose.min == null) pose.min = m.getMinZoom(); m.setMinZoom(11); }
      repouso = { center: lote || pose.center, zoom: Math.min(loteZoom, cabe), padding: { top: Math.max(0, d), bottom: Math.max(0, -d), left: 0, right: 0 } };
      m.jumpTo(repouso);
    } catch (e) {}
    desenharJa();
  }
  function buscarLote() {
    fetch("/consulta/mapa?lat=" + LAT.toFixed(6) + "&lon=" + LON.toFixed(6)).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      var f = (d.features || []).filter(function (x) { return x.properties.papel === "lote"; })[0];
      if (f) loteGeo = f.geometry;
      if (!f) { lote = [LON, LAT]; return enquadrar(); }
      var a = [Infinity, Infinity, -Infinity, -Infinity];
      (function anda(c) { if (typeof c[0] === "number") { a[0] = Math.min(a[0], c[0]); a[1] = Math.min(a[1], c[1]); a[2] = Math.max(a[2], c[0]); a[3] = Math.max(a[3], c[1]); } else c.forEach(anda); })(f.geometry.coordinates);
      lote = [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2]; enquadrar();
    }).catch(function () { lote = [LON, LAT]; enquadrar(); });
  }

  /* ---------- o assunto aceso no mapa ----------
     Cada assunto é um desenho em SVG por cima do mapa, refeito a cada quadro com a câmera (render), mais etiquetas em HTML. O volume dos
     Estudos é o único que entra no mapa de verdade (uma camada por andar, para cada um subir na sua vez). Tudo some por fade ao sair. */
  var ouvindoQ = null, tema = null, voltando = false, relVolta = 0, vivos = [], opAntes = null, volIds = [], relVol = 0, voo = 0, pitchRep = 0, Rv = 58, primeira = false;
  function inclinacao() { return noEstreito() ? 50 : 55; }
  function s(tag, cls, pai) { var e = document.createElementNS(NS, tag); if (cls) e.setAttribute("class", cls); if (pai) pai.appendChild(e); return e; }
  function suave(t) { t = Math.max(0, Math.min(1, t)); return 1 - Math.pow(1 - t, 3); }
  function aneisDe(g) { return !g ? [] : g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (p) { return p[0]; }); }
  function andar(la, lo, dx, dy) { return [lo + dx / (111320 * Math.cos(la * Math.PI / 180)), la + dy / 110540]; }
  function caminho(m, anel) { return "M" + anel.map(function (c) { var p = m.project(c); return p.x.toFixed(1) + " " + p.y.toFixed(1); }).join("L") + "Z"; }
  function circulo(r) { var a = []; for (var i = 0; i < 72; i++) a.push(andar(LAT, LON, r * Math.sin(i * Math.PI / 36), r * Math.cos(i * Math.PI / 36))); return a; }

  /* o espaço livre em volta do centro: entre os balões, na largura; do topo ao pé, na altura */
  function livre() {
    var c = caixa(), o = centro();
    if (noEstreito()) return { w: c.w - 40, h: 2 * Math.min(o.y - 100, 210) };
    return { w: c.w - 2 * (balao.lei.offsetLeft + balao.lei.offsetWidth) - 50, h: 2 * Math.min(o.y - 125, c.h - o.y - 120) };
  }
  function zoomDe(mpp) { return Math.log2(78271.5 * Math.cos(LAT * Math.PI / 180) / mpp); }
  function zoomRaio(rx, ry, pitch) { var l = livre(); return zoomDe(Math.max(2 * rx / l.w, 2.1 * ry * Math.cos(pitch * Math.PI / 180) / l.h)); }
  function voar(alvo, ms) {
    var m = mapa(); if (!m || !repouso) return;
    try {
      if (pose && pose.min == null) pose.min = m.getMinZoom();
      m.setMinZoom(10);
      var vez = ++voo;
      m.easeTo({ center: alvo.center || repouso.center, zoom: Math.max(10, Math.min(19.4, alvo.zoom)), pitch: alvo.pitch, bearing: alvo.bearing == null ? m.getBearing() : alvo.bearing, padding: repouso.padding,
        duration: ms, essential: true, easing: function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; } });
      /* no quadro em que chega, uma deriva quase parada toma o lugar do giro do mapa (mapa-3d.js espera enquanto o mapa se move):
         dá para ler as etiquetas, e o giro não volta a inclinar a câmera no meio do assunto */
      m.once("moveend", function () {
        if (vez !== voo || !tema || saindo) return;
        m.easeTo({ bearing: m.getBearing() + (alvo.parado ? .01 : 5), duration: 90000, essential: true, easing: function (t) { return t; } });
      });
    } catch (e) {}
  }

  /* prédios: some o que atrapalha o assunto, e volta ao que era */
  function predios(op, sel) {
    var m = mapa(); if (!m || !mapaEl.classList.contains("mapa-3d")) return;
    var ids = ["predios-3d", "predios-perto", "predios-g1", "predios-g2", "predios-g3", "predios-g4", "predios-sel"];
    try {
      if (!opAntes) { opAntes = {}; ids.forEach(function (id) { if (m.getLayer(id)) opAntes[id] = m.getPaintProperty(id, "fill-extrusion-opacity"); }); }
      ids.forEach(function (id) {
        if (!m.getLayer(id) || typeof opAntes[id] !== "number") return;
        m.setPaintProperty(id, "fill-extrusion-opacity-transition", { duration: 450, delay: 0 });
        m.setPaintProperty(id, "fill-extrusion-opacity", id === "predios-sel" ? (sel == null ? opAntes[id] : sel) : op == null ? opAntes[id] : opAntes[id] * op);
      });
      if (op == null && sel == null) opAntes = null;
    } catch (e) {}
  }

  function desenho(k) {
    var d = { k: k, g: s("g", "e6-tema e6-t-" + k), et: [], t0: performance.now(), rot: document.createElement("div") };
    d.rot.className = "e6-rots"; svg.insertBefore(d.g, svg.firstChild); palco.appendChild(d.rot);
    d.p = function (atraso, dura) { return suave((performance.now() - d.t0 - (atraso || 0)) / (dura || 800)); };
    /* etiqueta presa a um lugar do mapa (ll) ou a um ponto da tela calculado a cada quadro (px) */
    d.etiqueta = function (onde, htmlE, cls, atraso) {
      var e = document.createElement("div"); e.className = "e6-et " + (cls || ""); e.innerHTML = htmlE; d.rot.appendChild(e);
      var o = { e: e, onde: onde, lado: 0, quando: performance.now() + (atraso || 0), w: 0, h: 0, fixa: /centro/.test(cls || "") }; d.et.push(o); return o;
    };
    vivos.push(d);
    requestAnimationFrame(function () { requestAnimationFrame(function () { d.g.classList.add("on"); }); });
    return d;
  }
  function apagar(d) {
    if (d.fim) return; d.fim = true;
    d.g.classList.remove("on"); if (d.leg) d.leg.classList.remove("on"); d.et.forEach(function (o) { o.e.classList.remove("on"); });
    setTimeout(function () { d.g.remove(); d.rot.remove(); vivos = vivos.filter(function (x) { return x !== d; }); }, 420);
  }
  function bate(a, b) { return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; }
  function etiquetas(m, d) {
    var c = caixa(), agora = performance.now(), cheios = [];
    [].forEach.call(el.querySelectorAll(noEstreito() ? ".e6-topo, .e6-ressalva" : ".e6-balao, .e6-topo, .e6-ressalva"), function (b) {
      var x = b.offsetLeft, y = b.offsetTop, w = b.offsetWidth; if (/e6-(topo|ressalva)/.test(b.className) && !noEstreito()) x -= w / 2;
      cheios.push([x - 6, y - 6, x + w + 6, y + b.offsetHeight + 6]);
    });
    if (noEstreito() && folha && folha.classList.contains("on")) cheios.push([0, c.h - folha.offsetHeight - 4, c.w, c.h]);
    if (d.lote && lote) { var z = m.project([LON, LAT]); cheios.push([z.x - 16, z.y - 16, z.x + 16, z.y + 16]); }
    d.et.forEach(function (o) {
      var p = typeof o.onde === "function" ? o.onde(m) : m.project(o.onde);
      if (!p || !isFinite(p.x)) return void o.e.classList.remove("on");
      if (!o.w) { o.w = o.e.offsetWidth; o.h = o.e.offsetHeight; }
      var f = 13, w = o.w, h = o.h, lados = o.fixa ? [[-w / 2, -h / 2]] : [[-w / 2, -h - f], [f, -h / 2], [-w - f, -h / 2], [-w / 2, f]], achou = false;
      for (var i = 0; i < lados.length && !achou; i++) {
        var q = (o.lado + i) % lados.length, x = p.x + lados[q][0], y = p.y + lados[q][1], r = [x, y, x + w, y + h];
        if (x < 4 || y < 4 || x + w > c.w - 4 || y + h > c.h - 4 || cheios.some(function (b) { return bate(r, b); })) continue;
        achou = true; o.lado = q; cheios.push([r[0] - 3, r[1] - 3, r[2] + 3, r[3] + 3]); o.e.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)";
      }
      o.e.classList.toggle("on", achou && agora >= o.quando && !d.fim);
    });
  }
  function quadro() {
    var m = mapa(); if (!m || !el || !(vivos.length || voltando)) return;
    desenhar();
    vivos.forEach(function (d) { try { if (d.passo) d.passo(m); if (!d.fim) etiquetas(m, d); else d.et.forEach(function (o) { o.e.classList.remove("on"); }); } catch (e) {} });
  }
  function foco(m, d, anel) {   // o papel cobre de leve o que está fora do assunto
    if (!d.foco) { d.foco = s("path", "e6-foco"); d.g.insertBefore(d.foco, d.g.firstChild); }
    var c = caixa(); d.foco.setAttribute("d", "M-9 -9H" + (c.w + 9) + "V" + (c.h + 9) + "H-9Z" + anel.map(function (a) { return caminho(m, a); }).join(""));
  }
  function legenda(d, htmlE) {   // uma linha embaixo do lote, sempre no mesmo lugar da tela
    var l = d.leg;
    if (!l) { l = d.leg = document.createElement("p"); l.className = "e6-leg"; d.rot.appendChild(l); requestAnimationFrame(function () { requestAnimationFrame(function () { if (!d.fim) l.classList.add("on"); }); }); }
    l.innerHTML = htmlE;
  }

  /* os números e o contorno dos andares: a mesma conta da Viabilidade (viabilidade.js), pedida uma vez por ficha */
  var viab = null;
  function viabilidade() {
    if (viab) return viab;
    var painel = ficha.querySelector(".aba-estudar"), src = painel && painel.getAttribute("data-viab-js");
    viab = (window.GabaritoViab && window.GabaritoViab.buscar ? Promise.resolve() : new Promise(function (ok, erro) {
      if (!src) return erro(new Error("sem estudo"));
      var x = document.createElement("script"); x.src = src; x.onload = ok; x.onerror = erro; document.head.appendChild(x);
    })).then(function () { return window.GabaritoViab.buscar(LAT, LON); }).then(function (D) {
      var V = window.GabaritoViab, v = D && D.ok && D.volume;
      if (!v || !v.formas || !v.formas.length) return null;
      var tetos = {}; try { tetos = JSON.parse(document.getElementById("dados-viab").textContent).tetos || {}; } catch (e) {}
      var pe = V.pe || 3, T = V.tetoDoLote(tetos, D), aMax = D.pvp && D.pvp.area_max ? +D.pvp.area_max : null;
      var rg = V.resumirRegimes(v, pe, T.teto, D.area_lote, D.ca_bas, D.ca_teto, aMax), r = rg.r, princ = r.maximo || r.basico;
      if (!r.n_volume || !princ) return null;
      var formas = rg.regime === "alternativa" && v.alternativa ? v.alternativa.formas : v.formas;
      var N = D.horizontal ? 1 : Math.max(1, Math.min(r.n_volume, princ.andares || r.n_volume)), soma = 0;
      var caps = r.andares.slice(0, N).map(function (a) { soma += a.area; return a.area; });
      var total = Math.min(soma, princ.potencial != null ? princ.potencial : soma), por = V.encher(caps, total), ac = 0;
      /* a forma de cada andar é a mesma da aba Viabilidade (viabilidade.js, andaresDoVolume): dentro dos recuos */
      var andares = V.andaresDoVolume(r.andares.slice(0, N), formas, { N: N, por: por }, false, v.mapa && v.mapa.fundo).map(function (f) {
        ac += por[f.k];
        return { aneis: f.aneis, pago: !(r.basico && ac <= r.basico.potencial + .5) };
      });
      return andares.length ? { andares: andares, terreo: formas.filter(function (x) { return Math.abs(x[0] - r.andares[0].lateral) < 1e-6; })[0][1], n: N, m2: total, pe: pe, falta: T.quem, temPago: andares.some(function (a) { return a.pago; }), suposto: !!D.lat_piso } : null;
    });
    viab.catch(function () { viab = null; });
    return viab;
  }

  function cores() { return html.getAttribute("data-tema") === "escuro" ? { base: "#E0684E", pago: "#E9B8A6" } : { base: "#B0402C", pago: "#DDA794" }; }
  function subirVolume(E) {
    var m = mapa(); if (!m) return;
    tirarVolume();
    /* antes dos prédios: transparentes, eles gravariam a profundidade e recortariam o volume por trás deles */
    var antes = (m.getStyle().layers || []).filter(function (l) { return /^predios-/.test(l.id) || l.type === "symbol"; })[0], c = cores(), passo = Math.min(45, 900 / E.andares.length);
    /* uma fonte só, num pedaço só (maxzoom 15): aproximar a câmera não refaz nem corta os andares */
    m.addSource("e6-vol", { type: "geojson", maxzoom: 15, tolerance: 0, data: { type: "FeatureCollection", features: E.andares.map(function (a, i) {
      return { type: "Feature", properties: { i: i }, geometry: { type: "MultiPolygon", coordinates: a.aneis.map(function (x) { return [x.concat([x[0]])]; }) } }; }) } });
    E.andares.forEach(function (a, i) {
      var id = "e6-vol-" + i;
      m.addLayer({ id: id, type: "fill-extrusion", source: "e6-vol", filter: ["==", ["get", "i"], i], paint: { "fill-extrusion-color": a.pago ? c.pago : c.base, "fill-extrusion-vertical-gradient": true, "fill-extrusion-base": 0, "fill-extrusion-height": 0,
        "fill-extrusion-base-transition": { duration: 650, delay: i * passo }, "fill-extrusion-height-transition": { duration: 650, delay: i * passo } } }, antes && antes.id);
      volIds.push(id);
    });
    relVol = setTimeout(function () {
      E.andares.forEach(function (a, i) {
        var id = "e6-vol-" + i; if (!m.getLayer(id)) return;
        m.setPaintProperty(id, "fill-extrusion-base", i * E.pe + (i ? .25 : 0)); m.setPaintProperty(id, "fill-extrusion-height", (i + 1) * E.pe - .1);
      });
    }, 260);
  }
  function baixarVolume() {
    var m = mapa(); clearTimeout(relVol); if (!m || !volIds.length) return;
    try { volIds.forEach(function (id) {
      ["base", "height"].forEach(function (x) { m.setPaintProperty(id, "fill-extrusion-" + x + "-transition", { duration: 380, delay: 0 }); m.setPaintProperty(id, "fill-extrusion-" + x, 0); });
    }); } catch (e) {}
    relVol = setTimeout(tirarVolume, 430);
  }
  function tirarVolume() {
    var m = mapa(); clearTimeout(relVol);
    if (m) volIds.forEach(function (id) { try { if (m.getLayer(id)) m.removeLayer(id); } catch (e) {} });
    if (m) try { if (m.getSource("e6-vol")) m.removeSource("e6-vol"); } catch (e) {}
    volIds = [];
  }

  /* pontos de interesse com lugar e nome: a mesma distância e a mesma escolha de saúde do fatos.js */
  var poi = null, HOSP = /\bhospital\b|santa casa|complexo hospitalar/i, NAO_HOSP = /\bdia\b|^cl[ií]nica|infantil|maternidade|olhos|oftalm|otorrino|ortoped|coluna|pl[aá]stica|psiq|veterin|ambulat/i;
  function lugares() {
    if (poi) return poi;
    poi = Promise.all([fetch("/static/perto/poi.json").then(function (r) { if (!r.ok) throw 0; return r.json(); }), G.entorno()]).then(function (R) {
      var P = R[0], m = {}, posto = null;
      for (var i = 0; i < P.c.length; i++) {
        var x = P.x0 + P.x[i] / 1e5, y = P.y0 + P.y[i] / 1e5, d = metros(x, y), b = P.bordas && P.bordas[i], qx = P.x[i], qy = P.y[i];
        if (b) for (var j = 0; j < b.length; j += 2) { qx += b[j]; qy += b[j + 1]; var bx = P.x0 + qx / 1e5, by = P.y0 + qy / 1e5, db = metros(bx, by); if (db < d) { d = db; x = bx; y = by; } }
        var cat = P.cats[P.c[i]], tipo = (P.tipos && P.tipos[P.t[i]]) || "", nome = (P.n && P.n[i]) || "", o = { d: d, ll: [x, y], nome: nome, min: aPe(d) };
        if (!m[cat] || d < m[cat].d) m[cat] = o;
        if (cat === "saude" && (/^Centro de sa/.test(tipo) || /UPA/.test(tipo) || (/^Hospital ou/.test(tipo) && HOSP.test(nome) && !NAO_HOSP.test(nome))) && (!posto || d < posto.d)) posto = o;
      }
      return { tres: [["Escola", m.escola], ["Saúde", posto || m.saude], ["Praça", m.praca]].filter(function (t) { return t[1]; }), resto: R[1].pontos.filter(function (p) { return /escola|saude|praca/.test(p.cat); }) };
    });
    poi.catch(function () { poi = null; });
    return poi;
  }
  var bairros = null;
  function contornoBairro() {
    bairros = bairros || fetch("/static/onde-bairros.json").then(function (r) { if (!r.ok) throw 0; return r.json(); });
    bairros.catch(function () { bairros = null; });
    function chave(x) { return String(x || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim(); }
    var sec = ficha.querySelector(".aba-mercado"), eu = chave((sec && sec.dataset.bairro) || G.bairro);
    return bairros.then(function (B) { var n = Object.keys(B).filter(function (x) { return chave(x) === eu; })[0]; return n && eu ? { nome: n, aneis: aneisDe(B[n]) } : null; });
  }

  var TEMAS = {
    lei: function (d) {
      var lot = aneisDe(loteGeo), area = null, fora = s("path", "e6-fora", d.g), dentro = s("path", "e6-dentro", d.g), borda = s("path", "e6-borda", d.g);
      voar({ zoom: Math.min(repouso.zoom + .55, G.zoomCabe(mapa(), livre().w, livre().h * .9)), pitch: 40 }, 950); predios(.45, .12);
      d.passo = function (m) {
        var L = lot.map(function (a) { return caminho(m, a); }).join(""), A = area ? area.map(function (a) { return caminho(m, a); }).join("") : "";
        borda.setAttribute("d", L); fora.setAttribute("d", L + A); dentro.setAttribute("d", A);
      };
      if (!lot.length) return legenda(d, "Contorno do lote: Não verificado");
      legenda(d, "Calculando os afastamentos…");
      viabilidade().then(function (E) {
        if (d.fim) return;
        if (!E) return legenda(d, "Afastamentos no mapa: Não verificado neste lote");
        area = E.terreo; dentro.classList.add("on"); fora.classList.add("on");
        legenda(d, '<span><i class="q-dentro"></i>onde cabe o térreo</span><span><i class="q-fora"></i>afastamentos</span>' + (E.suposto ? "<small>Nos lados, 5 m é suposição do estudo</small>" : ""));
      }).catch(function () { if (!d.fim) legenda(d, "Não consegui calcular os afastamentos agora"); });
    },
    estudar: function (d) {
      var lot = aneisDe(loteGeo), borda = s("path", "e6-borda", d.g);
      d.passo = function (m) { borda.setAttribute("d", lot.map(function (a) { return caminho(m, a); }).join("")); };
      voar({ zoom: Math.min(repouso.zoom, 18.2), pitch: 58 }, 900); predios(.5, 0);
      legenda(d, "Calculando o volume…");
      viabilidade().then(function (E) {
        if (d.fim) return;
        if (!E) { predios(null, null); return legenda(d, "Volume: Não verificado neste lote"); }
        var alto = E.n * E.pe, o = centro();
        voar({ zoom: Math.min(repouso.zoom + .4, G.zoomCabe(mapa(), livre().w, livre().h), zoomDe(alto / Math.max(110, o.y - 170))), pitch: 58 }, 900);
        subirVolume(E);
        legenda(d, "<b>" + E.n + (E.n === 1 ? " andar" : " andares") + "</b><b>" + n0(E.m2) + " m²</b>" + (E.temPago ? '<span><i class="q-base"></i>sem pagar</span><span><i class="q-pago"></i>com potencial pago</span>' : "") +
          "<small>Volume teórico" + (E.falta.length ? ". Falta verificar " + esc(E.falta.join(" e ")) : "") + "</small>");
      }).catch(function () { if (!d.fim) { predios(null, null); legenda(d, "Não consegui calcular o volume agora"); } });
    },
    transporte: function (d) {
      d.lote = true;
      var R5 = 320, pontos = [], anelG = s("path", "e6-passeio", d.g), g = s("g", "", d.g);
      voar({ center: [LON, LAT], zoom: zoomRaio(R5, R5, 46), pitch: 46 }, 1000); predios(.4, null);
      var raio = R5;
      d.passo = function (m) {
        var r = raio * d.p(500, 1300), a = circulo(Math.max(1, r)); foco(m, d, [a]); anelG.setAttribute("d", caminho(m, a));
        pontos.forEach(function (p) { var q = m.project(p.ll), on = p.d <= r + 2 ? 1 : 0; p.c.setAttribute("cx", q.x); p.c.setAttribute("cy", q.y); p.c.setAttribute("class", "e6-ponto" + (p.forte ? " forte" : "") + (on ? " on" : "")); });
      };
      var M = window.TransporteMotor;
      if (!M) return legenda(d, "Pontos de ônibus: Não verificado");
      M.carrega().then(function (R) {
        if (d.fim) return;
        var todos = R.perto(LON, LAT, 640).sort(function (a, b) { return a[1] - b[1]; }).filter(function (x) { return R.porParada[x[0]].length; });
        if (!todos.length) return legenda(d, "Nenhum ponto a até 10 min a pé");
        if (todos[0][1] > R5) { raio = 640; voar({ center: [LON, LAT], zoom: zoomRaio(raio, raio, 46), pitch: 46 }, 900); }
        var fortes = [];
        todos.filter(function (x) { return x[1] <= raio; }).forEach(function (x) {
          var ll = [R.lon[x[0]], R.lat[x[0]]], linhas = {}; R.porParada[x[0]].forEach(function (y) { linhas[R.padroes[y[0]].r] = 1; });
          var p = { ll: ll, d: x[1], n: Object.keys(linhas).length, nome: R.nomeParada.get(x[0]), c: s("circle", "e6-ponto", g) };
          p.forte = fortes.length < 3 && !fortes.some(function (f) { return Math.hypot((f.ll[0] - ll[0]) * 104600, (f.ll[1] - ll[1]) * 110540) < 70; });
          p.c.setAttribute("r", p.forte ? 7 : 3.6); if (p.forte) fortes.push(p); pontos.push(p);
        });
        fortes.forEach(function (p) {
          d.etiqueta(p.ll, "<b>" + Math.max(1, Math.round(p.d * 1.25 / 80)) + " min</b>" + (p.nome ? esc("Metrô " + p.nome) : p.n + (p.n === 1 ? " linha" : " linhas")), "", 600 + 900 * p.d / raio);
        });
        legenda(d, '<span><i class="q-ponto"></i>ponto de ônibus</span><span><i class="q-anel"></i>' + (raio === R5 ? 5 : 10) + " min a pé</span>");
      }).catch(function () { if (!d.fim) legenda(d, "Não consegui carregar os pontos agora"); });
    },
    entorno: function (d) {
      var g = s("g", "", d.g), fios = [], pts = [];
      d.lote = true;
      voar({ center: [LON, LAT], zoom: repouso.zoom - 1, pitch: 46 }, 1000); predios(.4, null);
      d.passo = function (m) {
        foco(m, d, []);
        var o = m.project([LON, LAT]);
        pts.forEach(function (p) { var q = m.project(p.ll); p.c.setAttribute("cx", q.x); p.c.setAttribute("cy", q.y); });
        fios.forEach(function (f, i) {
          var q = m.project(f.ll), t = d.p(250 + i * 160, 800);
          f.l.setAttribute("d", "M" + o.x + " " + o.y + "L" + (o.x + (q.x - o.x) * t) + " " + (o.y + (q.y - o.y) * t));
          f.c.setAttribute("cx", q.x); f.c.setAttribute("cy", q.y); f.c.setAttribute("class", "e6-ponto forte" + (t > .93 ? " on" : ""));
        });
      };
      lugares().then(function (P) {
        if (d.fim) return;
        if (!P.tres.length) return legenda(d, "Lugares perto: Não verificado");
        var x0 = LON, x1 = LON, y0 = LAT, y1 = LAT;
        P.tres.forEach(function (t) { var q = t[1].ll; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
        var r = Math.max(90, Math.hypot((x1 - x0) * 52300, (y1 - y0) * 55270)) * 1.12;   // o mapa gira: vale a diagonal
        voar({ center: [(x0 + x1) / 2, (y0 + y1) / 2], zoom: Math.min(repouso.zoom, zoomRaio(r, r, 46)), pitch: 46 }, 1000);
        P.resto.forEach(function (p) { var c = s("circle", "e6-ponto on", g); c.setAttribute("r", 3); pts.push({ ll: p.ll, c: c }); });
        P.tres.forEach(function (t, i) {
          var l = s("path", "e6-fio", g), c = s("circle", "e6-ponto forte", g); c.setAttribute("r", 7); fios.push({ ll: t[1].ll, l: l, c: c });
          d.etiqueta(t[1].ll, "<b>" + t[1].min + " min</b>" + t[0], "", 800 + i * 160);
        });
        legenda(d, '<span><i class="q-ponto"></i>mais perto, a pé</span><span><i class="q-mini"></i>outros até 10 min</span>');
      }).catch(function () { if (!d.fim) legenda(d, "Não consegui carregar os lugares agora"); });
    },
    mercado: function (d) {
      var borda = s("path", "e6-bairro", d.g);
      contornoBairro().then(function (B) {
        if (d.fim) return;
        if (!B) return legenda(d, "Contorno do bairro: Não verificado");
        var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        B.aneis.forEach(function (a) { a.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); });
        var c = [(x0 + x1) / 2, (y0 + y1) / 2], rx = (x1 - x0) * 52300, ry = (y1 - y0) * 55270, r = Math.max(rx, ry) * 1.08;
        voar({ center: c, zoom: zoomRaio(r, r, 40), pitch: 40 }, 1200); predios(.5, null);
        d.passo = function (m) { foco(m, d, B.aneis); borda.setAttribute("d", B.aneis.map(function (a) { return caminho(m, a); }).join("")); };
        d.etiqueta([LON, LAT], "seu lote", "mini", 900);
        legenda(d, "<b>" + esc(B.nome) + "</b><span>o bairro, não o lote</span>");
      }).catch(function () { if (!d.fim) legenda(d, "Não consegui carregar o bairro agora"); });
    },
    levar: function (d) {
      var lot = aneisDe(loteGeo).sort(function (a, b) { return b.length - a.length; })[0];
      if (!lot) return legenda(d, "Contorno do lote: Não verificado");
      var kx = 111320 * Math.cos(LAT * Math.PI / 180), P = lot.slice(0, -1);
      function dir(a, b) { return Math.atan2((b[1] - a[1]) * 110540, (b[0] - a[0]) * kx); }
      /* cantos quase retos não contam: a cota é do lado inteiro */
      P = P.filter(function (p, i) { var a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], v = Math.abs(dir(a, p) - dir(p, b)) % (2 * Math.PI); return Math.min(v, 2 * Math.PI - v) > .07; });
      var lados = P.map(function (p, i) { var q = P[(i + 1) % P.length]; return { a: p, b: q, m: Math.hypot((q[0] - p[0]) * kx, (q[1] - p[1]) * 110540) }; });
      var maior = lados.slice().sort(function (a, b) { return b.m - a.m; })[0], b0 = mapa().getBearing(), alvo = -dir(maior.a, maior.b) * 180 / Math.PI;
      while (alvo - b0 > 45) alvo -= 90; while (alvo - b0 < -45) alvo += 90;
      html.classList.add("mapa-plano");
      voar({ zoom: Math.min(19.4, G.zoomCabe(mapa(), livre().w * .82, livre().h * .82)), pitch: 0, bearing: alvo, parado: true }, 1050); predios(.12, 0);
      var borda = s("path", "e6-borda", d.g), cx = 0, cy = 0; P.forEach(function (p) { cx += p[0] / P.length; cy += p[1] / P.length; });
      var soma = 0; P.forEach(function (p, i) { var q = P[(i + 1) % P.length]; soma += (p[0] * q[1] - q[0] * p[1]); });
      var sinal = soma > 0 ? 1 : -1;
      lados.forEach(function (l, i) {
        l.c = s("path", "e6-cota", d.g);
        if (l.m < 2) return;
        d.etiqueta(function (m) { var n = fora(m, l, 27); return { x: n.mx, y: n.my }; }, (Math.round(l.m * 10) / 10).toLocaleString("pt-BR", { minimumFractionDigits: 1 }) + " m", "cota centro", 700 + i * 70);
      });
      if (G.areaTxt) d.etiqueta([cx, cy], "<b>" + G.areaTxt + "</b>", "centro limpa", 500);
      function fora(m, l, dist) {
        var a = m.project(l.a), b = m.project(l.b), dx = b.x - a.x, dy = b.y - a.y, n = Math.hypot(dx, dy) || 1, nx = -dy / n * sinal, ny = dx / n * sinal;   // para fora do lote
        return { ax: a.x + nx * dist, ay: a.y + ny * dist, bx: b.x + nx * dist, by: b.y + ny * dist, mx: (a.x + b.x) / 2 + nx * dist, my: (a.y + b.y) / 2 + ny * dist, nx: nx, ny: ny };
      }
      d.passo = function (m) {
        borda.setAttribute("d", caminho(m, lot));
        lados.forEach(function (l, i) {
          var f = fora(m, l, 13), t = d.p(500 + i * 60, 600), qx = (f.ax + f.bx) / 2, qy = (f.ay + f.by) / 2, ax = qx + (f.ax - qx) * t, ay = qy + (f.ay - qy) * t, bx = qx + (f.bx - qx) * t, by = qy + (f.by - qy) * t;
          l.c.setAttribute("d", "M" + ax + " " + ay + "L" + bx + " " + by + "M" + (ax - f.nx * 5) + " " + (ay - f.ny * 5) + "l" + f.nx * 10 + " " + f.ny * 10 + "M" + (bx - f.nx * 5) + " " + (by - f.ny * 5) + "l" + f.nx * 10 + " " + f.ny * 10);
        });
      };
      legenda(d, "Medidas pelo contorno do cadastro da Prefeitura (CTM)");
    }
  };

  function trocarTema(k) {
    var m = mapa(); if (!ativa || saindo || !m || !repouso || !lote) return;
    if ((tema && tema.k) === k || (!tema && !k)) return;
    var estavaVoltando = voltando; clearTimeout(relVolta); voltando = false;
    if (!tema && !estavaVoltando) pitchRep = m.getPitch();   // volta para onde estava: a primeira inclinação do mapa pode ainda estar no meio
    if (tema) { apagar(tema); baixarVolume(); }
    tema = null; html.classList.remove("mapa-plano");
    if (k) {
      if (ouvindoQ !== m) { ouvindoQ = m; m.on("render", quadro); }
      tema = desenho(k); html.classList.add("mapa-plano");   // enquanto há assunto aceso, a inclinação é daqui
      el.classList.add("tema-on");
      try { TEMAS[k](tema); } catch (e) {}
      quadro();
    } else {
      predios(null, null); el.classList.remove("tema-on");
      voltando = true;
      voar({ zoom: repouso.zoom, pitch: pitchRep }, 900);
      relVolta = setTimeout(function () { voltando = false; html.classList.remove("mapa-plano"); desenharJa(); }, 960);
    }
  }
  function limparTema() {   // sem animação: a página vai trocar
    clearTimeout(relVolta); voo++; voltando = false;
    var m = mapa();
    if (m) try { m.stop(); m.off("render", quadro); ouvindoQ = null; } catch (e) {}
    predios(null, null); tirarVolume();
    vivos.forEach(function (d) { d.fim = true; d.g.remove(); d.rot.remove(); }); vivos = []; tema = null;
    html.classList.remove("mapa-plano"); if (el) el.classList.remove("tema-on", "com-tema");
  }

  /* no celular a ressalva fica em cima dos balões: eles descem a altura dela (refeito quando a tela muda) */
  function medirAviso() {
    var av = el && el.querySelector(".e6-ressalva");
    if (el) el.style.setProperty("--e6-av", (av && noEstreito() ? av.offsetHeight + 4 : 0) + "px");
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
    if (m) { var c = m.getCenter(); pose = { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), min: null, padding: m.getPadding() }; }
    window.scrollTo(0, 0);
    html.classList.add("e6-on");
    montar();
    medirAviso();
    enquadrar(); desenharJa();
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (el) el.classList.add("visivel"); }); });
    /* o mapa pode chegar depois, ou outra aba ainda estar devolvendo a câmera dela */
    [250, 900, 1800, 3500, 6000].forEach(function (ms) { agendar(function () { enquadrar(); }, ms); });
    agendar(function espera() { if (!mapa()) return agendar(espera, 400); if (!ouvindo) enquadrar(); }, 400);
  }
  function sair() {
    limparAgenda(); clearTimeout(relTema);
    if (!ativa) return;
    limparTema();
    ativa = false; aberto = null;
    if (el) el.remove();
    el = null; palco = null; balao = {}; traco = {}; folha = null;
    html.classList.remove("e6-on");
    var m = mapa();
    if (m) try {
      m.resize();
      if (pose && pose.min != null) m.setMinZoom(pose.min);
      if (pose) m.jumpTo({ center: pose.center, zoom: pose.zoom, pitch: mapaEl.classList.contains("mapa-3d") ? Math.max(pose.pitch, inclinacao()) : pose.pitch, padding: pose.padding });
      window.dispatchEvent(new Event("resize"));   // mapa.js refaz a margem da faixa com a caixa já no lugar normal
    } catch (e) {}
  }
  function ir(k) {
    var b = ficha.querySelector('.abas [data-aba="' + k + '"]');
    if (!b || saindo) return;
    saindo = true; limparAgenda(); clearTimeout(relTema);
    /* um véu de papel cobre a volta da câmera: quem clica está com o assunto aceso e o mapa em outra pose */
    var veu = document.createElement("div"); veu.className = "e6-veu"; document.body.appendChild(veu);
    veu.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 210, easing: "ease", fill: "forwards" });
    el.classList.remove("visivel"); el.classList.add("saindo");
    setTimeout(function () {
      saindo = false;
      sair();                 // primeiro a página volta ao normal, depois a aba: o v2.js mede a caixa do mapa
      b.click();
      veu.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 480, delay: 60, easing: "ease", fill: "both" }).onfinish = function () { veu.remove(); };
      [document.querySelector(".consulta-topo")].forEach(function (x) { if (x && x.animate) x.animate([{ opacity: .25 }, { opacity: 1 }], { duration: 380, easing: "ease" }); });
    }, 230);
  }

  new MutationObserver(function () {
    if ((ficha.getAttribute("data-aba") || "inicio") === "inicio") { clearTimeout(relogio); relogio = setTimeout(entrar, 30); }
    else sair();
  }).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  window.addEventListener("resize", function () {
    if (!ativa || saindo) return;
    clearTimeout(window._e6r); window._e6r = setTimeout(function () { marcar(null); fecharFolha(); clearTimeout(relTema); limparTema(); loteZoom = null; medirAviso(); enquadrar(); desenharJa(); }, 120);
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted && ativa) { sair(); entrar(); } });

  daFicha(); doTransporte(); doEntorno(); doMercado(); buscarLote(); entrar();
})();
