/* Entrada, versão 2: "em volta do lote". O mapa cobre a tela, o lote fica no meio e cada assunto é um balão preso a ele por um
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
  var ITENS = [
    { k: "lei", d: "O que pode construir: zona, coeficientes, afastamentos, altura e proteções, com a fonte." },
    { k: "estudar", d: "Quantos m² e andares cabem, onde bate sol e de onde vem o vento." },
    { k: "transporte", d: "Linhas de ônibus e metrô perto, para onde vão e quanto tempo leva." },
    { k: "entorno", d: "Escolas, saúde, praças, parques e obras aprovadas, a pé." },
    { k: "levar", d: "" },
    { k: "mercado", d: "Quanto a Prefeitura considerou por m² nas compras da região. Não é o preço do lote." }
  ];
  ITENS.forEach(function (it) { it.t = G.nomes[it.k]; });
  ITENS[4].d = G.levar().l;
  var fatos = {}, el = null, svg = null, balao = {}, traco = {}, anel = null, folha = null, aberto = null;
  var ativa = false, saindo = false, relogio = 0, pose = null, lote = null, loteZoom = null, ouvindo = null, agendados = [];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function n0(v) { return Math.round(v).toLocaleString("pt-BR"); }
  function icone(k) { return '<svg class="e2-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICO[k] + '"/></svg>'; }
  function metros(x, y) { return Math.hypot((x - LON) * 111320 * Math.cos(LAT * Math.PI / 180), (y - LAT) * 110540); }
  function aPe(m) { return Math.max(1, Math.ceil(m * 1.25 / 80)); }
  function noEstreito() { return window.innerWidth < 760; }
  function toque() { return window.matchMedia("(hover: none)").matches; }

  /* ---------- os dados de cada balão ---------- */
  function fato(k, num, sub) { fatos[k] = { n: num, s: sub }; preencher(k); }
  function preencher(k) {
    var b = balao[k]; if (!b) return;
    var f = fatos[k], n = b.querySelector(".e2-num"), s = b.querySelector(".e2-sub");
    b.classList.toggle("esperando", f === undefined);
    n.textContent = f && f.n || ""; s.textContent = f && f.s || "";
    n.hidden = f !== undefined && !(f && f.n); s.hidden = f !== undefined && !(f && f.s);
    desenharJa();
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
    el = document.createElement("div"); el.className = "e2";
    svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "e2-tracos"); svg.setAttribute("aria-hidden", "true");
    el.appendChild(svg);
    anel = document.createElement("div"); anel.className = "e2-anel"; anel.setAttribute("aria-hidden", "true"); el.appendChild(anel);

    var topo = document.createElement("div"); topo.className = "e2-topo";
    var end = mapaEl.getAttribute("data-endereco") || "", meta = document.getElementById("ficha-meta"), bairro = meta && meta.dataset.bairro;
    topo.innerHTML = '<h2 class="e2-end"><small>Seu lote</small><span>' + esc(end || "Ponto pesquisado") + (bairro ? " · " + esc(bairro) : "") + '</span></h2>' +
      '<button type="button" class="e2-outro" aria-expanded="false">Outro lote</button>' +
      '<form class="e2-busca" hidden><input type="text" name="q" aria-label="Endereço ou índice cadastral" placeholder="Endereço ou índice cadastral" autocomplete="off" enterkeyhint="search"><button type="submit">Consultar</button><button type="button" class="e2-fecha" aria-label="Fechar a busca">×</button></form>';
    el.appendChild(topo);
    ligarBusca(topo);
    el.insertAdjacentHTML("beforeend", G.avisoHTML("e2-ressalva"));

    var nav = document.createElement("div"); nav.className = "e2-baloes";
    ITENS.forEach(function (it, i) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "e2-balao e2-" + it.k; b.style.setProperty("--i", i);
      b.innerHTML = (it.k === "mercado" ? '<span class="e2-do">Sobre o bairro, não o lote</span>' : "") +
        '<span class="e2-tit">' + icone(it.k) + "<b>" + esc(it.t) + '</b></span><strong class="e2-num"></strong><span class="e2-sub"></span>' +
        '<span class="e2-mais"><span><em>' + esc(it.d) + '</em><i>Abrir →</i></span></span>';
      b.addEventListener("click", function (e) {
        /* no toque o primeiro toque só mostra; o segundo (ou "Abrir") entra. No celular a descrição vem numa folha embaixo. */
        if (noEstreito()) return abrirFolha(it);
        if (toque() && !b.classList.contains("aberto")) { marcar(it.k); e.preventDefault(); return; }
        ir(it.k);
      });
      b.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse" && !noEstreito()) marcar(it.k); });
      b.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse" && aberto === it.k) marcar(null); });
      b.addEventListener("focus", function () { if (!noEstreito() && b.matches(":focus-visible")) marcar(it.k); });
      b.addEventListener("blur", function () { if (aberto === it.k && !toque()) marcar(null); });
      balao[it.k] = b; nav.appendChild(b);
      if (it.k !== "mercado") {
        var p = document.createElementNS(NS, "path"); p.setAttribute("class", "e2-traco"); p.setAttribute("pathLength", "1"); p.style.setProperty("--i", i);
        var c = document.createElementNS(NS, "circle"); c.setAttribute("class", "e2-ponta"); c.setAttribute("r", "3.5"); c.style.setProperty("--i", i);
        svg.appendChild(p); svg.appendChild(c); traco[it.k] = [p, c];
      }
    });
    el.appendChild(nav);

    folha = document.createElement("div"); folha.className = "e2-folha"; folha.setAttribute("role", "dialog"); folha.inert = true;
    el.appendChild(folha);
    el.addEventListener("click", function (e) { if (!e.target.closest(".e2-balao, .e2-folha")) { marcar(null); fecharFolha(); } });
    el.addEventListener("keydown", function (e) { if (e.key === "Escape") { marcar(null); fecharFolha(); } });
    document.body.appendChild(el);
    ITENS.forEach(function (it) { preencher(it.k); });
  }

  function marcar(k) {
    aberto = k;
    Object.keys(balao).forEach(function (x) { balao[x].classList.toggle("aberto", x === k); });
    Object.keys(traco).forEach(function (x) { traco[x].forEach(function (e) { e.classList.toggle("aceso", x === k); }); });
  }
  function abrirFolha(it) {
    marcar(it.k);
    var f = fatos[it.k] || {};
    folha.setAttribute("aria-label", it.t);
    folha.innerHTML = '<span class="e2-tit">' + icone(it.k) + "<b>" + esc(it.t) + "</b></span>" +
      (f.n ? '<strong class="e2-num">' + esc(f.n) + "</strong>" : "") + (f.s ? '<span class="e2-sub">' + esc(f.s) + "</span>" : "") +
      "<em>" + esc(it.d) + '</em><span class="e2-folha-bts"><button type="button" class="e2-nao">Voltar</button><button type="button" class="e2-sim">Abrir →</button></span>';
    folha.querySelector(".e2-nao").addEventListener("click", function () { marcar(null); fecharFolha(); });
    folha.querySelector(".e2-sim").addEventListener("click", function () { ir(it.k); });
    folha.inert = false; folha.classList.add("on");
  }
  function fecharFolha() { if (folha) { folha.classList.remove("on"); folha.inert = true; } }

  function ligarBusca(topo) {
    var bt = topo.querySelector(".e2-outro"), form = topo.querySelector(".e2-busca"), campo = form.querySelector("input");
    function ver(on) { form.hidden = !on; topo.classList.toggle("buscando", on); bt.setAttribute("aria-expanded", on); if (on) campo.focus(); }
    bt.addEventListener("click", function () { ver(true); });
    form.querySelector(".e2-fecha").addEventListener("click", function () { ver(false); bt.focus(); });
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
    if (m && lote) { var p = m.project(lote); if (isFinite(p.x) && Math.abs(p.x - o.x) < 140 && Math.abs(p.y - o.y) < 140) o = { x: p.x, y: p.y }; }
    anel.style.left = o.x + "px"; anel.style.top = o.y + "px";
    /* anel e traços só com o mapa desenhado: antes disso a imagem está atrasada em relação à câmera e eles caem fora do lote */
    if (m && m.isStyleLoaded()) el.classList.add("mapa-ok");
    var R = noEstreito() ? 40 : 58;
    Object.keys(traco).forEach(function (k) {
      var b = balao[k], l = b.offsetLeft, t = b.offsetTop, w = b.offsetWidth, h = b.offsetHeight, x, y, d;
      /* o traço sai do anel do lote e chega na beirada do balão que olha para ele; no fim um trecho reto, como em prancha */
      if (noEstreito() ? k !== "levar" : k !== "levar") {
        if (noEstreito()) {
          var emCima = t < o.y; x = l + w / 2; y = emCima ? t + h : t;
        } else { var esq = l + w / 2 < o.x; x = esq ? l + w : l; y = t + Math.min(h / 2, 46); }
      } else { x = l + w / 2; y = t; }
      var dx = x - o.x, dy = y - o.y, n = Math.hypot(dx, dy) || 1, ax = o.x + dx / n * R, ay = o.y + dy / n * R;
      if (k === "levar") d = "M" + ax + " " + ay + "L" + x + " " + y;
      else if (noEstreito()) d = "M" + ax + " " + ay + "L" + x + " " + (y + (t < o.y ? 18 : -18)) + "L" + x + " " + y;
      else d = "M" + ax + " " + ay + "L" + (x + (dx < 0 ? 40 : -40)) + " " + y + "L" + x + " " + y;
      if (k === "levar" && noEstreito()) d = "";   // no celular ele fica embaixo dos outros dois: o traço passaria por eles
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
    if (ouvindo !== m) { ouvindo = m; m.on("moveend", function () { if (ativa) desenharJa(); }); m.on("idle", function () { if (ativa && el && !el.classList.contains("mapa-ok")) desenharJa(); }); }
    if (!pose) { var c = m.getCenter(); pose = { center: [c.lng, c.lat], zoom: m.getZoom(), padding: m.getPadding() }; }
    if (loteZoom === null) loteZoom = pose.zoom + (noEstreito() ? 0 : 0.35);
    try {
      m.resize();
      var o = centro(), h = caixa().h, d = 2 * o.y - h;
      /* lote enorme: afasta até caber no miolo entre os balões */
      var miolo = noEstreito() ? Math.max(120, balao.transporte.offsetTop - balao.lei.offsetTop - balao.lei.offsetHeight) : h * .55;
      var cabe = G.zoomCabe(m, caixa().w * (noEstreito() ? 1 : .5), miolo);
      if (cabe < 16) { if (pose.min == null) pose.min = m.getMinZoom(); m.setMinZoom(11); }
      m.jumpTo({ center: lote || pose.center, zoom: Math.min(loteZoom, cabe), padding: { top: Math.max(0, d), bottom: Math.max(0, -d), left: 0, right: 0 } });
    } catch (e) {}
    desenharJa();
  }
  function buscarLote() {
    fetch("/consulta/mapa?lat=" + LAT.toFixed(6) + "&lon=" + LON.toFixed(6)).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      var f = (d.features || []).filter(function (x) { return x.properties.papel === "lote"; })[0];
      if (!f) { lote = [LON, LAT]; return enquadrar(); }
      var a = [Infinity, Infinity, -Infinity, -Infinity];
      (function anda(c) { if (typeof c[0] === "number") { a[0] = Math.min(a[0], c[0]); a[1] = Math.min(a[1], c[1]); a[2] = Math.max(a[2], c[0]); a[3] = Math.max(a[3], c[1]); } else c.forEach(anda); })(f.geometry.coordinates);
      lote = [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2]; enquadrar();
    }).catch(function () { lote = [LON, LAT]; enquadrar(); });
  }

  /* no celular a ressalva fica em cima dos balões: eles descem a altura dela (refeito quando a tela muda) */
  function medirAviso() {
    var av = el && el.querySelector(".e2-ressalva");
    if (el) el.style.setProperty("--e2-av", (av && noEstreito() ? av.offsetHeight + 4 : 0) + "px");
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
    html.classList.add("e2-on");
    montar();
    medirAviso();
    enquadrar(); desenharJa();
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (el) el.classList.add("visivel"); }); });
    /* o mapa pode chegar depois, ou outra aba ainda estar devolvendo a câmera dela */
    [250, 900, 1800, 3500, 6000].forEach(function (ms) { agendar(function () { enquadrar(); }, ms); });
    agendar(function espera() { if (!mapa()) return agendar(espera, 400); if (!ouvindo) enquadrar(); }, 400);
  }
  function sair() {
    limparAgenda();
    if (!ativa) return;
    ativa = false; aberto = null;
    if (el) el.remove();
    el = null; balao = {}; traco = {}; folha = null;
    html.classList.remove("e2-on");
    var m = mapa();
    if (m) try {
      m.resize();
      if (pose && pose.min != null) m.setMinZoom(pose.min);
      if (pose) m.jumpTo({ center: pose.center, zoom: pose.zoom, padding: pose.padding });
      window.dispatchEvent(new Event("resize"));   // mapa.js refaz a margem da faixa com a caixa já no lugar normal
    } catch (e) {}
  }
  function ir(k) {
    var b = ficha.querySelector('.abas [data-aba="' + k + '"]');
    if (!b || saindo) return;
    saindo = true; limparAgenda();
    el.classList.remove("visivel"); el.classList.add("saindo");
    setTimeout(function () {
      saindo = false;
      sair();                 // primeiro a página volta ao normal, depois a aba: o v2.js mede a caixa do mapa
      b.click();
      [document.querySelector(".consulta-topo")].forEach(function (x) { if (x && x.animate) x.animate([{ opacity: .25 }, { opacity: 1 }], { duration: 380, easing: "ease" }); });
    }, 220);
  }

  new MutationObserver(function () {
    if ((ficha.getAttribute("data-aba") || "inicio") === "inicio") { clearTimeout(relogio); relogio = setTimeout(entrar, 30); }
    else sair();
  }).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  window.addEventListener("resize", function () {
    if (!ativa || saindo) return;
    clearTimeout(window._e2r); window._e2r = setTimeout(function () { marcar(null); fecharFolha(); loteZoom = null; medirAviso(); enquadrar(); desenharJa(); }, 120);
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted && ativa) { sair(); entrar(); } });

  daFicha(); doTransporte(); doEntorno(); doMercado(); buscarLote(); entrar();
})();
