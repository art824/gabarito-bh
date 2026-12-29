/* Três abas do lote. A escolha feita antes da busca viaja em sessionStorage ("gab-aba", vale 3 min: o servidor grátis pode
   demorar a acordar) e a aba aberta fica no endereço (#estudar, #levar), para sobreviver ao recarregar. */
(function () {
  "use strict";
  var ABAS = ["inicio", "lei", "estudar", "transporte", "entorno", "levar", "mercado"], CHAVE = "gab-aba";
  function gtagAba(nome, onde) { try { if (window.gtag) window.gtag("event", nome, { onde: onde }); } catch (e) {} }
  function setas(botoes, escolher) {   // ← → entre as abas, como manda o padrão de teclado
    botoes.forEach(function (b, i) {
      b.addEventListener("keydown", function (e) {
        var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        var n = botoes[(i + d + botoes.length) % botoes.length];
        n.focus(); escolher(n.getAttribute("data-aba"), true);
      });
    });
  }

  /* antes da busca */
  document.querySelectorAll("[data-escolha]").forEach(function (caixa) {
    var botoes = [].slice.call(caixa.querySelectorAll("[data-aba]"));
    var enviar = caixa.querySelector('button[type="submit"]');
    var campoEnd = caixa.querySelector("#busca-input, #campo-endereco");
    var exemplo = campoEnd ? campoEnd.getAttribute("placeholder") : "";
    var textos = { lei: ["Consultar", exemplo], estudar: ["Estudar", "Endereço do lote para estudar"], levar: ["Baixar", "Endereço do lote para baixar"], mercado: ["Comparar", "Endereço do lote"] };
    function escolher(aba, gesto) {
      botoes.forEach(function (b) {
        var on = b.getAttribute("data-aba") === aba;
        b.setAttribute("aria-checked", on); b.tabIndex = on ? 0 : -1;
      });
      // o campo e o botão acompanham a aba (só o texto: o envio é sempre o mesmo)
      if (enviar) enviar.textContent = textos[aba][0];
      if (campoEnd) campoEnd.setAttribute("placeholder", textos[aba][1]);
      caixa.querySelectorAll("[data-frase]").forEach(function (p) { p.classList.toggle("ativa", p.getAttribute("data-frase") === aba); });
      try {
        if (aba === "lei") sessionStorage.removeItem(CHAVE);
        else sessionStorage.setItem(CHAVE, JSON.stringify({ aba: aba, t: Date.now() }));
      } catch (e) {}
      if (gesto) gtagAba("aba_escolhida", "antes_da_busca_" + aba);
    }
    botoes.forEach(function (b) {
      b.addEventListener("click", function () {
        escolher(b.getAttribute("data-aba"), true);
        var campo = document.querySelector("#busca-input:not([hidden]), #busca-indice:not([hidden]), #campo-endereco:not([hidden]), #campo-indice:not([hidden])");
        if (campo && window.matchMedia("(hover: hover)").matches) campo.focus({ preventScroll: true });
      });
    });
    setas(botoes, escolher);
    escolher("lei", false);   // a página sempre abre na lei (e apaga uma escolha velha)
    window.addEventListener("pageshow", function (e) {   // voltou pelo "voltar": o que está marcado volta a valer
      var m = caixa.querySelector('[aria-checked="true"]');
      if (e.persisted && enviar) enviar.disabled = false;   // voltou do cache com o botão travado em "Consultando…"
      if (e.persisted && m) escolher(m.getAttribute("data-aba"), false);
    });
  });

  /* na ficha */
  var ficha = document.querySelector(".ficha"), barra = ficha && ficha.querySelector(".abas");
  if (!barra) {   // ficha sem abas (lote sem zoneamento): a escolha da busca não passa para o lote seguinte
    if (ficha) try { sessionStorage.removeItem(CHAVE); } catch (e) {}
    return;
  }
  var nav = document.querySelector("nav");
  function medirNav() { document.documentElement.style.setProperty("--nav-h", nav.offsetHeight + "px"); }
  if (nav) { medirNav(); if (window.ResizeObserver) new ResizeObserver(medirNav).observe(nav); }
  var botoes = [].slice.call(barra.querySelectorAll("[data-aba]"));
  /* o texto da aba que sai se desfaz por cima enquanto o da nova aparece: uma cópia só do que está na tela, por meio segundo */
  function cruzar() {
    [].forEach.call(ficha.querySelectorAll(":scope > .aba-sai"), function (e) { e.remove(); });
    var sai = document.createElement("div");
    sai.className = "aba-sai"; sai.setAttribute("aria-hidden", "true"); sai.inert = true;
    var f = ficha.getBoundingClientRect(), base = barra.getBoundingClientRect().bottom, topoSai = barra.offsetTop + barra.offsetHeight;
    sai.style.top = topoSai + "px";
    /* primeiro mede tudo, depois copia: intercalar as duas coisas refazia o desenho da página a cada bloco */
    [].map.call(ficha.children, function (c) { return [c, c.getBoundingClientRect(), getComputedStyle(c).display]; }).forEach(function (par) {
      var c = par[0], r = par[1];
      if (c === barra || !r.height || r.bottom < base || r.top > window.innerHeight || c.tagName === "DIALOG") return;
      var n = c.cloneNode(true);
      [n].concat([].slice.call(n.querySelectorAll("[id]"))).forEach(function (x) { x.removeAttribute("id"); });
      n.style.display = par[2];   /* a cópia sai das regras da aba: sem isto o painel que sai sumia de uma vez */
      n.style.position = "absolute"; n.style.margin = "0"; n.style.left = (r.left - f.left - ficha.clientLeft) + "px"; n.style.width = r.width + "px";
      n.style.top = (r.top - f.top - ficha.clientTop - topoSai) + "px"; n.style.height = r.height + "px"; n.style.boxSizing = "border-box";
      sai.appendChild(n);
    });
    ficha.appendChild(sai);
    setTimeout(function () { sai.remove(); }, 200);
  }
  /* a ficha muda de altura junto, sem pulo (o que vem depois dela desliza em vez de saltar) */
  var relogioAltura = 0, relogioMedida = 0;
  function soltarAltura() { ficha.style.height = ficha.style.transition = ficha.style.overflow = ""; }
  function deslizar(de) {
    clearTimeout(relogioAltura); soltarAltura();
    if (document.documentElement.classList.contains("lado")) return;   // ao lado a altura é fixa e o clip travava a rolagem por meio segundo
    var para = ficha.offsetHeight;
    if (!de || de === para) return;
    ficha.style.height = de + "px"; ficha.style.overflow = "clip";    // "clip" não desfaz a barra de abas grudada
    void ficha.offsetHeight;
    ficha.style.transition = "height .36s ease .12s"; ficha.style.height = para + "px";
    relogioAltura = setTimeout(soltarAltura, 520);
  }
  function abrir(aba, gesto, doHistorico) {
    if (ABAS.indexOf(aba) < 0) aba = "inicio";
    var de = ficha.getAttribute("data-aba");
    if (gesto && aba === ficha.getAttribute("data-aba")) return;
    /* entre a ficha de baixo e a vista lateral (v2.js), o navegador desliza uma na outra; a troca em si é a mesma */
    if (gesto && window.gabTroca && window.gabTroca(aba, function () { abrir(aba, gesto, doHistorico); })) return;
    /* na troca entre a ficha de baixo e a do lado, quem desfaz o antigo e traz o novo é o v2.js: aqui só a troca */
    var junto = gesto && window.gabTrocando;
    var antesH = gesto && !junto ? ficha.offsetHeight : 0;
    /* ao lado (Estudos/Baixar) quem rola é a própria ficha: a aba nova abre do começo, e a cópia que se desfaz fica no lugar certo */
    if (gesto && !junto && document.documentElement.classList.contains("lado") && ficha.scrollTop) ficha.scrollTop = 0;
    if (gesto && !junto) cruzar();
    ficha.setAttribute("data-aba", aba);
    botoes.forEach(function (b) {
      var on = b.getAttribute("data-aba") === aba;
      b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
    });
    if (!gesto) return;
    deslizar(antesH);
    if (!doHistorico) guardarEndereco(de, aba);
    // quem trocou de aba lá embaixo volta ao começo da aba, não ao meio dela
    var topo = ficha.getBoundingClientRect().top + window.pageYOffset - (nav ? nav.offsetHeight : 0);
    // Transporte, Por perto e o início vivem do mapa: volta ao topo da página, para ele aparecer
    if (aba === "transporte" || aba === "entorno" || aba === "inicio") topo = 0;
    if (!junto && window.pageYOffset > topo) window.scrollTo({ top: topo, behavior: "smooth" });
    // a planta se mede pelo tamanho na tela (só existe na "A lei", e depois de a passagem acabar: medir no meio custava um quadro longo)
    clearTimeout(relogioMedida);
    if (aba === "lei") relogioMedida = setTimeout(function () { window.dispatchEvent(new Event("resize")); }, de === "inicio" ? 450 : 1300);
    gtagAba("aba_aberta", aba);
  }
  /* sair do Início cria um passo no histórico: o "voltar" do navegador devolve as opções, não a página anterior */
  function guardarEndereco(de, aba) {
    var url = location.pathname + location.search + (aba === "inicio" ? "" : "#" + aba);
    try {
      if ((de || "inicio") === "inicio" && aba !== "inicio") { history.scrollRestoration = "manual"; (window.gabPush || history.pushState.bind(history))({ gabAba: 1 }, "", url); }
      else if (aba === "inicio" && history.state && history.state.gabAba) history.back();
      else (window.gabReplace || history.replaceState.bind(history))(history.state, "", url);
    } catch (e) {}
  }
  /* "hashchange" e não "popstate": o base.html segura o popstate para o GA4 */
  window.addEventListener("hashchange", function () {
    var h = location.hash.slice(1);
    if (!h || ABAS.indexOf(h) >= 0) abrir(h || "inicio", true, true);
  });
  botoes.forEach(function (b) { b.addEventListener("click", function () { abrir(b.getAttribute("data-aba"), true); }); });
  setas(botoes, abrir);

  /* barra com mais abas do que cabe: a aba aberta fica sempre à vista, e a beirada esmaece quando há mais para o lado */
  var inicioBotao = barra.querySelector('[data-aba="inicio"]');
  if (inicioBotao) inicioBotao.setAttribute("aria-label", "Início: todas as opções");
  function beiradas() {
    var sobra = barra.scrollWidth - barra.clientWidth;
    barra.classList.toggle("mais-esq", barra.scrollLeft > 4);
    barra.classList.toggle("mais-dir", sobra - barra.scrollLeft > 4);
  }
  function mostrarAberta(suave) {
    var b = barra.querySelector('[aria-selected="true"]');
    if (b && barra.clientWidth && barra.scrollWidth > barra.clientWidth) {
      var r = b.getBoundingClientRect(), c = barra.getBoundingClientRect(), folga = 36;
      var d = r.left < c.left + folga ? r.left - c.left - folga : r.right > c.right - folga ? r.right - c.right + folga : 0;
      if (d) barra.scrollBy({ left: d, behavior: suave ? "smooth" : "instant" });
    }
    beiradas();
  }
  barra.addEventListener("scroll", beiradas, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(function () { mostrarAberta(false); }).observe(barra);
  new MutationObserver(function () { requestAnimationFrame(function () { mostrarAberta(true); }); }).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  ficha.querySelectorAll("[data-ir-aba]").forEach(function (b) {
    b.addEventListener("click", function () { abrir(b.getAttribute("data-ir-aba"), true); });
  });
  ficha.querySelectorAll("[data-ir-planta]").forEach(function (b) {
    b.addEventListener("click", function () {
      var p = document.getElementById("anexo-interativo");
      if (p) window.scrollTo({ top: p.getBoundingClientRect().top + window.pageYOffset - (nav ? nav.offsetHeight : 0) - barra.offsetHeight, behavior: "smooth" });
    });
  });
  ficha.querySelectorAll("[data-copiar]").forEach(function (b) {
    b.addEventListener("click", function () {
      var o = document.getElementById("copiar-link");
      if (!o) return;
      /* copia de verdade (o botão da ficha, no toque, abre a folha de compartilhar) e só confirma depois de copiar */
      var url = location.origin + o.getAttribute("data-permalink"), antes = b.getAttribute("data-rotulo") || b.textContent;
      var falhou = function () { window.prompt("Copie o link:", url); };
      if (!navigator.clipboard || !navigator.clipboard.writeText) return falhou();
      navigator.clipboard.writeText(url).then(function () {
        b.setAttribute("data-rotulo", antes); b.textContent = "Link copiado";
        setTimeout(function () { b.textContent = antes; }, 1800);
        try { if (window.gtag) window.gtag("event", "link_copiado"); } catch (e) {}
      }, falhou);
    });
  });

  var inicial = location.hash.slice(1);
  if (ABAS.indexOf(inicial) < 0) {
    try {
      var g = JSON.parse(sessionStorage.getItem(CHAVE) || "null");
      inicial = g && Date.now() - g.t < 180000 ? g.aba : "inicio";
    } catch (e) { inicial = "inicio"; }
    if (inicial !== "inicio") try { (window.gabReplace || history.replaceState.bind(history))(history.state, "", location.pathname + location.search + "#" + inicial); } catch (e) {}
  }
  try { sessionStorage.removeItem(CHAVE); } catch (e) {}
  abrir(inicial, false);
  if (inicial !== "inicio" && ABAS.indexOf(inicial) >= 0) gtagAba("aba_aberta", inicial);   // ficha que já abre numa aba também conta
})();
