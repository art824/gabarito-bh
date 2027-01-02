/* Rodada de 26/12: ajustes da aba "A lei". O sol tem aba própria; baixar mora na aba Baixar. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha");
  if (!ficha || !ficha.querySelector(".abas")) return;
  function ir(item) {
    var aba = ficha.querySelector('.abas [data-aba="levar"]'), alvo = ficha.querySelector('[data-painel="' + item + '"]');
    if (aba) aba.click();
    var seletor = ficha.querySelector('[data-levar="' + item + '"]');
    if (seletor) seletor.click();
    if (!alvo) return;
    setTimeout(function () {
      alvo.scrollIntoView({ behavior: "smooth", block: "nearest" });
      alvo.classList.add("apontado"); setTimeout(function () { alvo.classList.remove("apontado"); }, 1600);
    }, 1100);   // depois do voo do mapa e da entrada da ficha (~0,9 s)
  }
  /* antes de quem abre as janelas antigas: na "A lei", pedir um arquivo leva para a aba Baixar, já no item certo */
  document.addEventListener("click", function (e) {
    if (!e.isTrusted || (ficha.getAttribute("data-aba") || "lei") !== "lei") return;
    var b = e.target.closest("#baixar-dxf, #baixar-dxf-mapa, [data-abre-3d]");
    if (!b || b.closest(".levar")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    ir(/baixar-dxf/.test(b.id) ? "dxf" : "entorno");
  }, true);
})();

/* 28/12 (pedido do Arthur): os três estudos (Viabilidade, Sol e Vento) com o mesmo palco. Uma regra só de câmera: o mesmo
   ângulo, o mesmo tamanho do lote na tela (pelo raio do lote, em metros) e o lote no meio da parte do desenho que a ficha não
   cobre. sol.js e vento.js (desenho próprio, projeção paralela) e viabilidade.js (mapa da ficha, MapLibre) leem daqui. */
window.GabaritoEstudoCamera = {
  el: 42, az: 35,   // altura da câmera acima do horizonte e de onde se olha (graus, a partir do sul, para a direita); no mapa, inclinação 48
  /* meia altura da vista, em metros, para o lado menor da tela: o lote e uma quadra em volta */
  meia: function (raioLote) { return Math.max(55, Math.min(160, 25 + 3.2 * (raioLote > 0 ? raioLote : 15))); },
  /* ao lado (computador), a ficha cobre o começo do desenho: quanto o centro desce para a direita, em px de tela */
  desloc: function (el) {
    if (!el || !document.documentElement.classList.contains("lado")) return 0;
    var f = document.querySelector(".ficha"), r = el.getBoundingClientRect();
    if (!f || !r.width) return 0;
    return Math.max(0, Math.min(r.width / 2, f.getBoundingClientRect().right - r.left)) / 2;
  }
};

/* vista lateral (Estudos e Baixar): ficha à esquerda, mapa à direita. Em tela estreita, desenho em cima e controles embaixo. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), mapa = document.getElementById("mapa-lote"), html = document.documentElement;
  if (!ficha || !mapa || !ficha.querySelector(".abas")) return;
  var largo = window.matchMedia("(min-width: 900px)");
  var semCena = 0, solCaixa = null, solFeito = false, trocando = false, fazendo = false, estudoAntes = null;
  function deLado(a) { return largo.matches && (a === "estudar" || a === "levar" || a === "transporte" || a === "entorno"); }
  function aba() { return ficha.getAttribute("data-aba") || "lei"; }

  /* 31/12 (pedido do Arthur): Estudos abre no Sol, depois Vento, depois Viabilidade (m² e andares, que não depende de WebGL).
     O seletor nasce na hora, sem esperar o 3D. */
  var escolhido = "sol", viabFeito = false, painelEst = ficha.querySelector(":scope > .aba-estudar");
  function hostEst() { return ficha.querySelector(":scope > .aba-estudar .estudo-painel"); }
  function tipos(host) {
    if (host.querySelector(":scope > .estudo-tipos")) return;
    host.innerHTML = '<div class="estudo-tipos estudo-tipos-3" role="group" aria-label="Qual estudo"><button type="button" data-estudo="sol" aria-pressed="true">Sol</button><button type="button" data-estudo="vento" aria-pressed="false" disabled>Vento</button><button type="button" data-estudo="viab" aria-pressed="false">Viabilidade</button></div><p class="estudo-espera">Preparando o estudo de sol…</p>';
    [].forEach.call(host.querySelectorAll(".estudo-tipos [data-estudo]"), function (b) {
      b.addEventListener("click", function () { escolher(b.getAttribute("data-estudo")); });
      /* o código do sol (~120 KB) vem quando o mouse chega no Sol ou no Vento, não ao abrir a aba */
      if (b.getAttribute("data-estudo") !== "viab") ["pointerenter", "focus"].forEach(function (ev) {
        b.addEventListener(ev, function () { if (window.gabCarregarSol && window.GabaritoCena) window.gabCarregarSol().catch(function () {}); });
      });
    });
    escolher(escolhido);
    if (window.GabaritoCena) document.dispatchEvent(new CustomEvent("gab:estudo-cena"));   // o vento acende se o 3D já chegou
  }
  /* 28/12: o mapa tem a mesma altura nos três estudos (a Viabilidade agora desenha o volume nele): não há mais o que crescer */
  function escolher(t) {
    var host = hostEst();
    escolhido = t;
    if (!host || !host.querySelector(":scope > .estudo-tipos")) return;
    [].forEach.call(host.querySelectorAll(".estudo-tipos [data-estudo]"), function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-estudo") === t ? "true" : "false"); });
    host.classList.toggle("so-viab", t === "viab"); host.classList.toggle("so-vento", t === "vento");
    mapa.classList.toggle("com-viab", t === "viab"); mapa.classList.toggle("com-vento", t === "vento");
    if (t === "viab") montarViab(host);
    else if (!trocando) montarSol();   // o vento precisa da cena do sol (prédios e lote): ela se monta por baixo, escondida
    document.dispatchEvent(new CustomEvent("gab:estudo", { detail: t }));
    window.dispatchEvent(new Event("resize"));   // o desenho que volta a aparecer (sol, vento) se redesenha no tamanho certo
  }
  window.gabEscolherEstudo = function (t) { var h = hostEst(); if (h && h.querySelector(":scope > .estudo-tipos")) escolher(t); else escolhido = t; };
  /* "Viabilidade, na aba Estudos" (Potencial construtivo, na aba A lei) */
  ficha.addEventListener("click", function (e) {
    var b = e.target.closest("[data-ir-viab]"), a = ficha.querySelector('.abas [data-aba="estudar"]');
    if (!b || !a) return;
    window.gabEscolherEstudo("viab");
    a.click(); try { a.focus({ preventScroll: true }); } catch (x) {}
  });
  /* viabilidade.js e o CSS dele vêm só quando a aba é tocada (ou o mouse passa nela); o pedido ao servidor sai no toque */
  var viabCarga = null;
  function carregarViab() {
    if (window.GabaritoViab && window.GabaritoViab.montar) return Promise.resolve();
    if (viabCarga || !painelEst) return viabCarga || Promise.reject(new Error("sem painel"));
    var css = painelEst.getAttribute("data-viab-css");
    if (css && !document.querySelector('link[data-viab]')) { var l = document.createElement("link"); l.rel = "stylesheet"; l.href = css; l.setAttribute("data-viab", ""); document.head.appendChild(l); }
    viabCarga = new Promise(function (ok, erro) {
      var s = document.createElement("script"); s.src = painelEst.getAttribute("data-viab-js");
      s.onload = ok; s.onerror = function () { s.remove(); viabCarga = null; erro(new Error("viabilidade.js")); };
      document.head.appendChild(s);
    });
    return viabCarga;
  }
  function adiantarViab(buscar) {
    carregarViab().then(function () { if (buscar) window.GabaritoViab.buscar(+mapa.getAttribute("data-lat"), +mapa.getAttribute("data-lon")).catch(function () {}); }).catch(function () {});
  }
  var abaEstBotao = ficha.querySelector('.abas [data-aba="estudar"]');
  if (abaEstBotao && painelEst) {
    ["pointerenter", "focus"].forEach(function (ev) { abaEstBotao.addEventListener(ev, function () { adiantarViab(false); if (window.gabCarregarSol && window.GabaritoCena) window.gabCarregarSol().catch(function () {}); }); });
    ["pointerdown", "click"].forEach(function (ev) { abaEstBotao.addEventListener(ev, function () { adiantarViab(true); }); });
  }
  function montarViab(host) {
    if (viabFeito) return;
    viabFeito = true;
    var dados = {};
    try { dados = JSON.parse(document.getElementById("dados-viab").textContent) || {}; } catch (e) {}
    carregarViab().then(function () {
      window.GabaritoViab.montar(host, { lat: +mapa.getAttribute("data-lat"), lon: +mapa.getAttribute("data-lon"), estudo: dados });
    }).catch(function () {
      viabFeito = false;
      var p = document.createElement("p"); p.className = "viab-espera viab-falhou"; p.textContent = "Não consegui carregar o estudo de viabilidade. Toque em Viabilidade de novo.";
      var velho = host.querySelector(":scope > .viab-falhou"); if (velho) velho.remove();
      host.appendChild(p);
    });
  }
  function montarSol() {
    if (aba() !== "estudar") return;
    var host0 = hostEst();
    if (host0) tipos(host0);
    if (solFeito || escolhido === "viab") return;
    var c = window.GabaritoCena, host = host0;
    if (!c && mapa.classList.contains("mapa-falhou")) { var e0 = ficha.querySelector(":scope > .aba-estudar .estudo-espera"); if (e0) e0.textContent = "O estudo de sol precisa do mapa em 3D, que não carregou neste aparelho."; }
    if (!c && !semCena) semCena = setTimeout(function () {   // sem WebGL o 3D nunca chega: diz isso em vez de "Preparando…" para sempre
      if (window.GabaritoCena && !mapa.classList.contains("mapa-falhou")) return;
      var e = ficha.querySelector(":scope > .aba-estudar .estudo-espera");
      if (e) e.textContent = "O estudo de sol precisa do mapa em 3D, que não carregou neste aparelho.";
    }, 20000);
    if (!c || !host) return;
    solFeito = true;
    var espera = host.querySelector(":scope > .estudo-espera"); if (espera) espera.remove();
    solCaixa = document.createElement("div"); solCaixa.className = "sol-lado"; mapa.appendChild(solCaixa);
    if (!document.querySelector('link[data-v2-sol]')) { /* estilos do estudo já estão em style.css */ }
    function abrir() {
      var ctx = {}; Object.keys(c).forEach(function (k) { ctx[k] = c[k]; });
      ctx.embutido = { palco: solCaixa, painel: host };
      /* a primeira cena (prédios, terreno a 5 m, ruas) se monta numa folga da página, não no quadro em que o estudo aparece */
      var primeira = true;
      ctx.cena = function (raio, forma, quando, leve) {
        if (primeira && !quando) { primeira = false; quando = new Promise(function (ok) { setTimeout(function () { if (window.requestIdleCallback) requestIdleCallback(ok, { timeout: 600 }); else ok(); }, 200); }); }
        return c.cena(raio, forma, quando, leve);
      };
      ctx.envelope = window.GabaritoEnvelope;
      window.GabaritoSol.abrir(ctx);
    }
    if (window.GabaritoSol && window.GabaritoSol.abrir) return abrir();
    /* a falha só apaga o que é do sol: o seletor e a viabilidade ficam */
    var falhou = function () {
      solFeito = false; if (solCaixa && solCaixa.parentNode) solCaixa.remove();
      [].forEach.call(host.querySelectorAll(":scope > :not(.estudo-tipos):not(.viab-painel):not(.viab-falhou):not(.vento-painel)"), function (n) { n.remove(); });
      var p = document.createElement("p"); p.className = "estudo-espera"; p.textContent = "Não consegui carregar o estudo. Toque em Sol de novo."; host.appendChild(p);
    };
    if (window.gabCarregarSol) return void window.gabCarregarSol().then(abrir).catch(falhou);   // o mesmo carregamento do palco (passar o mouse na aba já começa): sol.js roda uma vez só
    var s = document.createElement("script");
    s.src = (document.querySelector("[data-sol-js]") || { getAttribute: function () { return "/static/sol.js"; } }).getAttribute("data-sol-js");
    s.onload = abrir; s.onerror = falhou;
    document.head.appendChild(s);
  }

  function aplicar() {
    var a = aba(), antes = html.classList.contains("lado"), agora = deLado(a), estudoAgora = a === "estudar";
    /* Estudos <-> Baixar, os dois ao lado: o estudo de sol se desfaz por cima (cópia do último quadro) ou entra por fade */
    var entreLados = estudoAntes !== null && estudoAntes !== estudoAgora && agora && antes && !trocando;
    if (entreLados && !estudoAgora) fantasma(copiarSol, "none", 420, 39);
    if (agora && !antes) window.scrollTo({ top: 0, behavior: "instant" });
    html.classList.toggle("lado", agora);
    html.classList.toggle("no-estudo", estudoAgora);
    if (!trocando) montarSol();   // no meio do voo, não: montar o estudo pesa (o fim do voo chama)
    if (antes !== agora && !trocando) setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 60);
    if (entreLados && estudoAgora) { mapa.classList.add("sol-oculto"); requestAnimationFrame(function () { requestAnimationFrame(function () { mapa.classList.remove("sol-oculto"); }); }); }
    estudoAntes = estudoAgora;
  }
  /* entre a ficha embaixo e a vista lateral (27/12): nada se apaga. A caixa do mapa voa do lugar antigo para o novo (o MapLibre se
     redesenha a cada quadro, mapa.js "voando"), a câmera anda junto, a ficha antiga se desfaz por cima e a nova entra deslizando. */
  var VOO = 820, CURVA = "cubic-bezier(.65,0,.35,1)", PROPS = ["position", "left", "top", "right", "bottom", "width", "height", "margin-top", "margin-bottom", "margin-left", "margin-right", "transition", "transform"];
  window.gabVooMs = VOO;
  var pendente = null, contaTroca = 0, acabarVoo = null, saiAtual = null;
  function suave(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function navBaixo() { var n = document.querySelector("nav"); return n ? n.getBoundingClientRect().bottom : 0; }
  function caixa(r) { return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  /* cópia do que está na tela, presa onde estava, para sumir por cima enquanto o novo entra (o original já mudou por baixo) */
  function copiar(g, alvo, comFilhos) {
    var r = alvo.getBoundingClientRect();
    if (!r.height || !r.width || r.bottom < 0 || r.top > window.innerHeight) return;
    var cs = getComputedStyle(alvo);
    if (cs.display === "none" || cs.visibility === "hidden") return;
    var n;
    if (!comFilhos) {
      n = alvo.cloneNode(true);
      n.style.display = cs.display;
    } else {
      n = document.createElement("div");
      ["backgroundColor", "borderTop", "borderRight", "borderBottom", "borderLeft", "boxShadow"].forEach(function (k) { n.style[k] = cs[k]; });
      n.style.overflow = "hidden";
      var ri = { l: r.left + alvo.clientLeft, t: r.top + alvo.clientTop };
      [].map.call(alvo.children, function (c) { return [c, c.getBoundingClientRect(), getComputedStyle(c)]; }).forEach(function (par) {
        var c = par[0], q = par[1], ccs = par[2];
        if (/^(DIALOG|SCRIPT|TEMPLATE)$/.test(c.tagName) || c.classList.contains("aba-sai") || !q.height || q.bottom < 0 || q.top > window.innerHeight || ccs.display === "none") return;
        var k = c.cloneNode(true);
        /* desenhos em canvas (planta, gráficos) saem em branco no clone: copia o quadro */
        var de = c.querySelectorAll("canvas"), para = k.querySelectorAll("canvas");
        for (var i = 0; i < de.length && i < 6; i++) try { if (de[i].width && de[i].height) para[i].getContext("2d").drawImage(de[i], 0, 0); } catch (e) {}
        k.style.display = ccs.display; k.style.position = "absolute"; k.style.margin = "0"; k.style.boxSizing = "border-box";
        k.style.left = (q.left - ri.l) + "px"; k.style.top = (q.top - ri.t) + "px"; k.style.width = q.width + "px"; k.style.height = q.height + "px";
        n.appendChild(k);
      });
    }
    [n].concat([].slice.call(n.querySelectorAll("[id]"))).forEach(function (x) { x.removeAttribute("id"); });
    n.style.position = "fixed"; n.style.margin = "0"; n.style.boxSizing = "border-box"; n.style.transform = "none"; n.style.translate = "none"; n.style.animation = "none"; n.style.opacity = "1";
    n.style.left = r.left + "px"; n.style.top = r.top + "px"; n.style.width = r.width + "px"; n.style.height = r.height + "px";
    g.appendChild(n);
  }
  /* o desenho do sol guarda o quadro (preserveDrawingBuffer): a cópia dele se desfaz por cima do mapa que já voa */
  function copiarSol(g) {
    var t = mapa.querySelector(".sol-lado .sol-tela");
    if (!t || !html.classList.contains("no-estudo") || mapa.classList.contains("com-viab") || mapa.classList.contains("com-vento")) return;   // o sol estava escondido: nada a desfazer
    var r = t.getBoundingClientRect();
    if (!r.width || !r.height || !t.width) return;
    var c = document.createElement("canvas");
    c.width = t.width; c.height = t.height;
    try { c.getContext("2d").drawImage(t, 0, 0); } catch (e) { return; }
    c.style.cssText = "position:fixed;margin:0;left:" + r.left + "px;top:" + r.top + "px;width:" + r.width + "px;height:" + r.height + "px";
    g.appendChild(c);
  }
  /* z: a cópia do estudo de sol fica logo depois do mapa (por cima dele e por baixo da ficha), não por cima de tudo */
  function fantasma(montar, para, ms, z) {
    var g = document.createElement("div");
    g.className = "troca-fantasma"; g.setAttribute("aria-hidden", "true"); g.inert = true;
    montar(g);
    if (!g.children.length) return;
    if (z === undefined) document.body.appendChild(g);
    else { g.style.zIndex = z; mapa.parentNode.insertBefore(g, mapa.nextSibling); }
    var a = g.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: para }], { duration: ms || 380, easing: "cubic-bezier(.4,0,.8,.4)", fill: "forwards" });
    var tirar = function () { if (g.parentNode) g.remove(); };
    a.onfinish = tirar; setTimeout(tirar, (ms || 380) + 400);
  }
  function mapaGL() { return window.GabaritoMapa || (window.GabaritoCena && window.GabaritoCena.map) || null; }
  function pose(m) { var c = m.getCenter(), p = m.getPadding(); return { center: [c.lng, c.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), padding: { top: p.top, bottom: p.bottom, left: p.left, right: p.right }, minZoom: m.getMinZoom() }; }
  /* a caixa do mapa de r0 até onde ela fica (r1), redimensionando de verdade; no fim volta a obedecer ao CSS sem mudar de tamanho */
  function voar(r0, r1, fim) {
    var guardado = PROPS.map(function (k) { return [k, mapa.style.getPropertyValue(k), mapa.style.getPropertyPriority(k)]; });
    function por(b) {
      [["left", b.left], ["top", b.top], ["width", b.width], ["height", b.height]].forEach(function (x) { mapa.style.setProperty(x[0], x[1] + "px", "important"); });
    }
    mapa.classList.add("voando", "sol-oculto");
    window.gabVoo = r1;
    /* durante o voo o mapa redesenha a cada quadro: com menos pixels pesa bem menos e, em 0,8 s, não se vê a diferença */
    var mv = mapaGL(), dprAntes = false;   // devolve o que havia (null = seguir a tela, que muda com zoom do navegador ou outro monitor)
    try { if (mv && mv.getPixelRatio() > 1.25) { dprAntes = { v: mv._overridePixelRatio == null ? null : mv._overridePixelRatio }; mv.setPixelRatio(1.25); } } catch (e) {}   // quem calcula câmera durante o voo (mercado.js) usa o tamanho de destino
    mapa.style.setProperty("position", "fixed", "important");
    ["right", "bottom"].forEach(function (k) { mapa.style.setProperty(k, "auto", "important"); });
    ["margin-top", "margin-bottom", "margin-left", "margin-right"].forEach(function (k) { mapa.style.setProperty(k, "0", "important"); });
    mapa.style.setProperty("transform", "none", "important");
    mapa.style.setProperty("transition", "none", "important");
    por(r0);
    void mapa.offsetWidth;
    mapa.style.setProperty("transition", ["left", "top", "width", "height"].map(function (k) { return k + " " + VOO + "ms " + CURVA; }).join(", ") + ", opacity .45s ease", "important");
    por(r1);
    var feito = false;
    function acabar(semFim) {
      if (feito) return;
      feito = true; acabarVoo = null;
      mapa.style.setProperty("transition", "none", "important");
      guardado.forEach(function (g) { if (g[1]) mapa.style.setProperty(g[0], g[1], g[2]); else mapa.style.removeProperty(g[0]); });
      mapa.classList.remove("voando"); window.gabVoo = null; window.gabAltoDe = 0;
      if (dprAntes && mv.getPixelRatio() === 1.25) try { mv.setPixelRatio(dprAntes.v); } catch (e) {}   // se a guarda de fluidez do 3D baixou no meio, fica a dela
      window.gabTrocando = false;   // o resize abaixo tem de valer (mapa.js e palco.js ignoram os do meio da troca)
      void mapa.offsetWidth;
      if (!guardado.some(function (g) { return g[0] === "transition" && g[1]; })) mapa.style.removeProperty("transition");
      window.dispatchEvent(new Event("resize"));
      conferirTela(); setTimeout(conferirTela, 300); setTimeout(conferirTela, 1200);
      /* o Mercado mira os bairros com a caixa ainda voando: a tela muda de largura no meio do movimento e a câmera chega deslocada.
         Pousada, ele reenquadra (o +0.5 passa pela trava dele contra resize repetido). */
      var alt = parseFloat(mapa.style.getPropertyValue("--palco-h"));
      if (aba() === "mercado" && alt) setTimeout(function () { if (aba() === "mercado" && !trocando) document.dispatchEvent(new CustomEvent("gab:mercado", { detail: { tipo: "redimensionar", alto: alt + .5 } })); }, 500);
      requestAnimationFrame(function () { if (!mapa.classList.contains("voando")) mapa.classList.remove("sol-oculto"); });   // se outro voo já começou, ele é que tira
      if (semFim !== true) try { fim(); } catch (e) { soltarTroca(); }
    }
    acabarVoo = acabar;
    setTimeout(acabar, VOO + 40);
    var vezVoo = contaTroca;   // a rede de segurança conta a partir do voo (a volta espera 230 ms antes, e um aparelho lento mais)
    setTimeout(function () { if (trocando && contaTroca === vezVoo) soltarTroca(); }, VOO + 2000);
  }
  /* depois do voo a tela do mapa tem de ter o tamanho da caixa (o último quadro do voo pode ter ficado para trás) */
  function conferirTela() {
    var mm = window.GabaritoMapa;
    if (!mm || mapa.classList.contains("voando") || mapa.classList.contains("tela-fixa")) return;
    var cv = mm.getCanvas(), w = mapa.clientWidth, h = mapa.clientHeight;
    if (/voo-diag/.test(location.search)) document.title = "caixa " + w + "x" + h + " tela " + cv.clientWidth + "x" + cv.clientHeight;
    if (w && (Math.abs(cv.clientWidth - w) > 1 || Math.abs(cv.clientHeight - h) > 1)) { try { mm.resize(); mm.redraw(); } catch (e) {} }
  }
  /* a ficha nova fica opaca logo no começo e continua deslizando: assim ela cobre o mapa que ainda está grande, em vez de deixá-lo
     aparecer por transparência */
  function entrarFicha(de, atraso, ms) {
    try { ficha.animate([{ opacity: 0, transform: de, easing: "ease-out" }, { opacity: 1, offset: .3 }, { opacity: 1, transform: "none" }], { duration: ms || 560, delay: atraso || 0, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" }); } catch (e) {}
  }
  function trocar(nova, fazer, vai, m, saiDaLei, voltaPraLei, sai) {
    var r0 = caixa(mapa.getBoundingClientRect()), topoV = navBaixo();
    if (vai && r0.top + r0.height < topoV + 40) r0 = { left: r0.left, top: topoV, width: r0.width, height: 0 };   // rolou a ficha para baixo: o mapa desce do topo
    window.gabAltoDe = r0.height;   // o estudo da aba Baixar, ao sair, fixa a tela do mapa nesta altura (a caixa ainda sai grande)
    /* a troca em si, de uma vez, por baixo */
    fazendo = true; try { fazer(); } finally { fazendo = false; }
    aplicar();
    window.scrollTo({ top: 0, behavior: "instant" });
    if (!vai) window.dispatchEvent(new Event("resize"));   // a caixa do mapa no lugar da "A lei" antes de medir onde ela vai parar
    /* depois de quem observa a aba (palco, Mercado) ter reagido: mede o destino e voa */
    Promise.resolve().then(function () {
      try { voarDaqui(); } catch (e) { soltarTroca(); }
    });
    function voarDaqui() {
      mapa.classList.add("sem-transicao"); void mapa.offsetWidth;
      var r1 = caixa(mapa.getBoundingClientRect());
      mapa.classList.remove("sem-transicao");
      voar(r0, r1, function () {
        trocando = false; window.gabTrocando = false;
        var poseVelha = window.gabPoseLei;
        if (!vai) setTimeout(function () { if (window.gabPoseLei === poseVelha) window.gabPoseLei = null; }, 400);   // um clique novo já guardou outra
        setTimeout(function () { if (!trocando) montarSol(); }, 120);   // se outra troca já começou, o fim dela monta   // fora do quadro em que o voo termina (montar o estudo pesa); montarSol confere a aba de novo
        var p = pendente; pendente = null;
        if (p && p[0] !== aba()) p[1]();
      });
      if (saiDaLei) {
        /* Estudos: a câmera se aproxima e põe o lote no meio da parte do mapa que a ficha não cobre; o estudo de sol entra por cima */
        var f = ficha.getBoundingClientRect(), esq = Math.max(24, Math.round(f.right - r1.left) + 28), pad = { top: 32, bottom: 32, left: esq, right: 32 };
        /* na Viabilidade, já a câmera do estudo (a mesma regra do Sol e do Vento); sem os dados dela ainda, a aproximação de antes */
        var cv = escolhido === "viab" && window.GabaritoViab && window.GabaritoViab.camAlvo ? window.GabaritoViab.camAlvo(r1.width, r1.height, pad) : null;
        if (cv) m.easeTo({ center: cv.center, zoom: cv.zoom, pitch: cv.pitch, bearing: cv.bearing, padding: pad, duration: VOO, easing: suave, essential: true });
        else m.easeTo({ center: window.gabPoseLei.center, zoom: Math.min(19, window.gabPoseLei.zoom + 0.6), padding: pad, duration: VOO, easing: suave, essential: true });
      } else if (voltaPraLei && window.gabPoseLei) {
        var q = window.gabPoseLei;
        m.easeTo({ center: q.center, zoom: q.zoom, pitch: q.pitch, bearing: q.bearing || 0, padding: q.padding, duration: VOO, easing: suave, essential: true });   // a Viabilidade gira o mapa
      }
      if (sai) try { sai.cancel(); } catch (e) {}
      saiAtual = null;
      entrarFicha(vai ? "translate(-36px, 0)" : "translate(0, 110px)", vai ? 260 : 60, vai ? 600 : 780);
      if (!vai) document.querySelectorAll(".consulta-topo > .modos, .consulta-topo > .caixa-busca").forEach(function (b) {
        try { b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 220, easing: "ease", fill: "backwards" }); } catch (e) {}
      });
    }
  }
  /* rede de segurança: se algo falhar no meio, a troca não fica presa (as abas voltariam a funcionar só recarregando) */
  function soltarTroca() {
    trocando = false; window.gabTrocando = false; fazendo = false; window.gabVoo = null; window.gabAltoDe = 0; pendente = null;
    var a = acabarVoo; acabarVoo = null;
    if (a) try { a(true); } catch (e) {}   // devolve os estilos que o voo pôs na caixa
    if (saiAtual) try { saiAtual.cancel(); } catch (e) {}   // a ficha que saía não fica invisível
    saiAtual = null;
    var ab = aba();
    ficha.querySelectorAll(".abas [data-aba]").forEach(function (b) { var s = b.getAttribute("data-aba") === ab; b.setAttribute("aria-selected", s ? "true" : "false"); b.tabIndex = s ? 0 : -1; });
    try { montarSol(); } catch (e) {}
    mapa.classList.remove("voando", "sol-oculto", "sem-transicao");
    window.dispatchEvent(new Event("resize"));
  }
  window.gabTroca = function (nova, fazer) {
    if (fazendo) return false;
    if (trocando) {
      pendente = [nova, fazer];
      ficha.querySelectorAll(".abas [data-aba]").forEach(function (b) { var s = b.getAttribute("data-aba") === nova; b.setAttribute("aria-selected", s ? "true" : "false"); b.tabIndex = s ? 0 : -1; });   // a aba tocada já acende
      return true;
    }
    var de = aba(), vai = deLado(nova);
    if (deLado(de) === vai) return false;
    trocando = true; window.gabTrocando = true;
    var vezTroca = ++contaTroca;
    setTimeout(function () { if (trocando && contaTroca === vezTroca) soltarTroca(); }, VOO + 2000);
    var m = mapaGL(), saiDaLei = vai && (de === "lei" || de === "inicio") && nova === "estudar" && m, voltaPraLei = !vai && de === "estudar" && (nova === "lei" || nova === "inicio") && m;   // o Início vale como a ficha: mesma câmera
    /* a câmera ainda voltando do Mercado: guarda a pose para onde ela vai, não o meio do caminho */
    if (saiDaLei) window.gabPoseLei = m.isMoving() && window.gabAlvoLei ? JSON.parse(JSON.stringify(window.gabAlvoLei)) : pose(m);
    if (vai) {
      /* indo para o lado: a ficha de baixo e a busca viram uma cópia que se desfaz descendo, enquanto tudo já muda por baixo */
      fantasma(function (g) {
        copiar(g, ficha, true);
        document.querySelectorAll(".consulta-topo > .modos, .consulta-topo > .caixa-busca, .doacao-cartao, footer").forEach(function (b) { copiar(g, b, false); });
      }, "translate(0, 26px)", 360);
      try { trocar(nova, fazer, vai, m, saiDaLei, voltaPraLei); } catch (e) { soltarTroca(); }
      return true;
    }
    /* voltando: a cópia perderia o desenho da coluna (ele depende da vista lateral), então o próprio cartão sai para a esquerda
       e o estudo de sol se desfaz por cima do mapa; só então a página muda e o mapa voa de volta */
    fantasma(copiarSol, "none", 620, 0);
    var sai = null;
    try { sai = ficha.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translate(-30px, 0)" }], { duration: 230, easing: "cubic-bezier(.4,0,.8,.4)", fill: "forwards" }); } catch (e) {}
    saiAtual = sai;
    setTimeout(function () { try { trocar(nova, fazer, vai, m, saiDaLei, voltaPraLei, sai); } catch (e) { soltarTroca(); } }, sai ? 230 : 0);
    return true;
  };
  new MutationObserver(aplicar).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  document.addEventListener("gabarito-cena", function () { if (!trocando) montarSol(); });
  largo.addEventListener("change", aplicar);
  aplicar();
})();

/* aba Baixar: uma lista; cada linha abre o seu item (que aparece no mapa) e "Todos os downloads" volta para a lista.
   Voltar não mexe no mapa: ele continua mostrando o último item aberto. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), caixa = ficha && ficha.querySelector(".levar");
  if (!caixa) return;
  caixa.classList.add("tudo-aberto");
  var html = document.documentElement, voltar = caixa.querySelector("[data-voltar-lista]");
  function linha(nome) { return caixa.querySelector('[data-abre-item="' + nome + '"]'); }
  function aoTopo() {   // o começo da lista ou do item fica à vista, sem animar a rolagem
    if (ficha.getAttribute("data-aba") !== "levar" || window.gabTrocando) return;   // vindo de outra aba, quem rola é a troca
    if (html.classList.contains("lado")) { if (ficha.scrollTop > 0) ficha.scrollTop = 0; return; }
    var r = caixa.getBoundingClientRect();
    if (r.top < 80) window.scrollTo(0, window.scrollY + r.top - 90);
  }
  function animar(cls) { caixa.classList.remove("lv-entra", "lv-volta"); void caixa.offsetWidth; caixa.classList.add(cls); }
  function abrir(nome) {
    var b = linha(nome);
    caixa.querySelectorAll("[data-abre-item]").forEach(function (x) { x.setAttribute("aria-expanded", x === b); });
    if (caixa.classList.contains("aberto")) return;
    caixa.classList.add("aberto"); animar("lv-entra"); aoTopo();
  }
  function fechar(gesto) {
    if (!caixa.classList.contains("aberto")) return;
    var b = linha(caixa.getAttribute("data-item"));
    caixa.classList.remove("aberto"); animar("lv-volta"); aoTopo();
    caixa.querySelectorAll("[data-abre-item]").forEach(function (x) { x.setAttribute("aria-expanded", "false"); });
    if (gesto && b) try { b.focus({ preventScroll: true }); } catch (e) {}
  }
  caixa.addEventListener("animationend", function (e) { if (e.target === caixa.querySelector(".levar-paineis") || e.target === caixa.querySelector(".levar-lista")) caixa.classList.remove("lv-entra", "lv-volta"); });
  /* quem escolhe o item é o seletor de sempre (levar.js, escondido): a linha só o aciona. Quem vem de fora
     (pedir o DXF na "A lei", "Quer baixar este estudo?") aciona o mesmo seletor e cai direto no item. */
  caixa.querySelectorAll("[data-levar]").forEach(function (t) { t.addEventListener("click", function () { abrir(t.getAttribute("data-levar")); }); });
  caixa.querySelectorAll("[data-abre-item]").forEach(function (b) {
    b.addEventListener("click", function () {
      var t = caixa.querySelector('[data-levar="' + b.getAttribute("data-abre-item") + '"]');
      if (t) t.click();
      if (voltar) try { voltar.focus({ preventScroll: true }); } catch (e) {}
    });
  });
  if (voltar) voltar.addEventListener("click", function () { fechar(true); });
  caixa.addEventListener("keydown", function (e) { if (e.key === "Escape" && caixa.classList.contains("aberto") && !e.target.closest(".levar-seg, .levar-chaves")) fechar(true); });
  caixa.querySelectorAll("[data-painel]").forEach(function (p) {
    function mostrar() {
      if (p.classList.contains("ativo")) return;
      var b = caixa.querySelector('[data-levar="' + p.getAttribute("data-painel") + '"]');
      if (b) b.click();
    }
    p.addEventListener("pointerdown", mostrar, true); p.addEventListener("focusin", mostrar);
  });
})();

/* quem abre a página já em #levar: a vista lateral entra depois de o mapa ter sido medido, então a câmera é reposta quando ele fica pronto */
document.addEventListener("gabarito-cena", function () {
  if (document.documentElement.classList.contains("lado")) [900, 2600].forEach(function (ms) { setTimeout(function () { window.dispatchEvent(new Event("resize")); }, ms); });
});

/* Mercado como ficha que rola: os quatro assuntos abertos, um embaixo do outro, nas proporções da ficha da lei */
(function () {
  "use strict";
  var painel = document.querySelector(".ficha > .aba-mercado");
  if (!painel) return;
  var caixa = painel.querySelector(".mk"), dlg = painel.querySelector(".mk-dialogo");
  var alvo = document.createElement("div"); alvo.className = "mkf"; caixa.parentNode.insertBefore(alvo, caixa.nextSibling);
  var MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"], feito = "";
  function mes(a) { var p = String(a || "").split("-"); return p[1] ? MESES[+p[1] - 1] + "/" + p[0] : p[0]; }
  function n0(v) { return Math.round(v).toLocaleString("pt-BR"); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function cel(k, v, sub, cls) { return '<div class="cel ' + (cls || "") + '"><span class="k">' + k + '</span><span class="v vnum">' + v + "</span>" + (sub ? '<span class="sub">' + sub + "</span>" : "") + "</div>"; }
  function barras(linhas, fmt) {
    var max = Math.max.apply(null, linhas.map(function (l) { return l.v || 0; })) || 1;
    return '<ul class="mkf-barras">' + linhas.map(function (l) {
      return "<li" + (l.forte ? ' class="forte"' : "") + (l.k ? ' data-k="' + esc(l.k) + '" data-t="' + l.t + '" tabindex="0" role="button"' : "") + "><span>" + esc(l.nome) + '</span><i style="width:' + (l.v ? Math.max(1, 100 * l.v / max) : 0) + '%"></i><b>' + (l.v ? fmt(l.v) + (l.obs || "") : "sem número") + "</b></li>";
    }).join("") + "</ul>";
  }
  function secao(n, titulo, fonte, corpo) { return '<section class="fsec"><header class="fsec-cab"><span class="num">0' + n + "</span><h3>" + titulo + '</h3><span class="fonte mono">' + fonte + "</span></header>" + corpo + "</section>"; }
  function reais(v) { return "R$ " + n0(v); }
  /* 27/12 (pedido do Arthur): a ficha do Mercado segue o modelo da ficha da lei: carimbo, linha de aviso, seções numeradas com
     células e, dentro delas, subtítulos com as barras numa caixa da mesma linha da ficha. */
  function sub(titulo, corpo, nota) { return '<div class="subcard-titulo"><h4>' + titulo + "</h4>" + (nota ? '<span class="fonte mono">' + nota + "</span>" : "") + '</div><div class="mkf-caixa">' + corpo + "</div>"; }
  function preco(M, t, nome, n) {
    var d = M.dados.tipos[t], b = d.bairro && d.bairro.r_m2, c = d.cidade.r_m2, per = mes(d.periodo[0]) + " a " + mes(d.periodo[1]), h = '<div class="celulas">';
    if (b && b.n) {
      var dif = Math.round((b.mediana / c.mediana - 1) * 100);
      h += cel("Mediana no bairro", reais(b.mediana) + " <i>/m²</i>", b.poucos_casos ? "Só " + n0(b.n) + " compras: pouco para concluir." : n0(b.n) + " compras, " + per, "cel-2");
      h += cel("Metade ficou entre", b.p25 ? reais(b.p25) + " e " + reais(b.p75) : "Não verificado", "", "cel-2");
      h += cel("Belo Horizonte", reais(c.mediana) + " <i>/m²</i>", dif ? "o bairro está " + Math.abs(dif) + "% " + (dif > 0 ? "acima" : "abaixo") : "o bairro está igual", "cel-2");
    } else {
      h += cel("Mediana no bairro", "Não verificado", b && b.concentrado ? "Um só endereço ou rua pesa demais nas compras." : "Menos de " + d.min_n + " compras de " + per + ".", "cel-3");
      h += cel("Belo Horizonte", reais(c.mediana) + " <i>/m²</i>", "Não vale como número deste bairro.", "cel-3");
    }
    h += "</div>";
    var viz = [M.meu].concat(M.viz).map(function (k) { var m = M.dados.mapa[t][k]; return { nome: M.nomeDe(k), v: m && !m[2] ? m[0] : null, forte: k === M.meu, k: k, t: t }; })
      .sort(function (a, b) { return (b.v || 0) - (a.v || 0); });
    var comNumero = viz.filter(function (l) { return l.v; });
    h += sub("Bairro e vizinhos", comNumero.length ? barras(comNumero, reais) + (comNumero.length < viz.length ? '<p class="mkf-nota">' + (viz.length - comNumero.length) + " sem compras suficientes.</p>" : "") : '<p class="mkf-nota">Nenhum deles tem compras suficientes.</p>', "R$ por m²");
    var anos = [], a; for (a = d.desde; a <= 2026; a++) { var q = d.bairro && d.bairro.por_ano[a]; anos.push({ nome: a + (a === 2026 ? "*" : ""), v: q && q.n ? q.mediana : null, forte: true }); }
    if (anos.some(function (l) { return l.v; })) h += sub("Ano a ano no bairro", barras(anos, reais), "R$ por m²");
    return secao(n, nome, "ITBI · PBH", h);
  }
  function obras(M, n) {
    var o = M.dados.obras;
    function lista(q) { var l = [], a; for (a = 2021; a <= 2026; a++) l.push({ nome: a + (a === 2026 ? "*" : ""), v: q && q[a] && q[a].n ? q[a].n : null, forte: true, obs: q && q[a] && q[a].n ? " · " + n0(q[a].unidades_residenciais || 0) + " unid." : "" }); return l; }
    return secao(n, "Obras no bairro", "PBH", sub("Projetos novos aprovados", barras(lista(o.projetos), n0), "aprovado não quer dizer construído") +
      sub("Habite-se: obras prontas", barras(lista(o.habitese), n0)));
  }
  function pintar() {
    var M = window.GabaritoMercado;
    /* desenha assim que os números chegam (os contornos dos vizinhos, 440 KB, vêm depois e só acrescentam as barras deles) */
    if (!M || !M.dados || feito === M.meu + ":" + M.viz.length) return;
    feito = M.meu + ":" + M.viz.length;
    var como = "";
    if (dlg) [].forEach.call(dlg.querySelectorAll("p"), function (p) { como += p.outerHTML; });
    var resumo = '<div class="celulas">' + [["terreno", "Terreno"], ["apartamento", "Apartamento"], ["casa", "Casa"]].map(function (t) {
      var b = M.dados.tipos[t[0]].bairro, r = b && b.r_m2;
      return cel(t[1], r && r.n ? reais(r.mediana) + " <i>/m²</i>" : "Não verificado", r && r.n ? n0(r.n) + " compras" : "poucas compras", "cel-2");
    }).join("") + "</div>";
    alvo.innerHTML = '<div class="carimbo"><div><span class="k">Documento</span><span class="titulo">Mercado do bairro</span></div>' +
      '<div><span class="k">Bairro</span><span class="v">' + esc(M.nomeDe(M.meu)) + "</span></div></div>" +
      '<div class="geocodificado"><span>Números do <b>bairro</b>, não deste lote. São os valores usados para o imposto de compra (ITBI), não preço de venda.</span></div>' +
      secao(1, "Resumo do bairro", "ITBI · PBH", resumo) +
      preco(M, "terreno", "Terreno", 2) + preco(M, "apartamento", "Apartamento", 3) + preco(M, "casa", "Casa", 4) + obras(M, 5);
    /* "Como ler estes números" é o "i" de sempre, junto do aviso de que os números são do bairro */
    var nota = alvo.querySelector(".geocodificado span");
    if (nota && window.GabaritoI) nota.insertAdjacentHTML("beforeend", " " + window.GabaritoI("Como ler estes números", como + "<p>* 2026 incompleto. Sem correção da inflação.</p>"));
  }
  /* até os números chegarem, a ficha diz que está buscando; se a busca falhar, mostra o mesmo aviso do mercado.js */
  alvo.innerHTML = '<p class="mkf-nota mkf-espera">Buscando os números do bairro…</p>';
  var num = caixa.querySelector(".mk-numero");
  if (num) new MutationObserver(function () {
    var e = !feito && num.querySelector(".mk-espera"), q = alvo.querySelector(".mkf-espera");
    if (e && q) q.textContent = e.textContent;
  }).observe(num, { childList: true, subtree: true });
  document.addEventListener("gab:mercado-dados", pintar);
  pintar();
})();

/* Estudos: seletor Sol | Vento. O vento (vento.js) usa o lote e os vizinhos que o estudo de sol já montou. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), mapa = document.getElementById("mapa-lote");
  if (!ficha || !mapa) return;
  var aqui = document.currentScript.src, caixa = null, painel = null, estudo = null, carregando = false;
  function arq(n) { return aqui.replace(/v2\.js.*$/, n); }
  function hostEst() { return ficha.querySelector(":scope > .aba-estudar .estudo-painel"); }
  /* o vento usa o lote e os prédios da cena 3D: acende quando ela existe (antes acendia quando o sol, que abria sozinho, ficava pronto) */
  function ligar() {
    var host = hostEst(), b = host && host.querySelector('.estudo-tipos [data-estudo="vento"]');
    if (!b || !b.disabled || !(window.GabaritoCena || window.GabaritoBlocos)) return;
    b.disabled = false; b.textContent = "Vento";
  }
  document.addEventListener("gab:estudo", function (e) {
    if (e.detail !== "vento") return;
    var host = hostEst();
    if (!host) return;
    try { if (window.gtag) window.gtag("event", "vento_aberto"); } catch (x) {}
    montar(host);
  });
  function montar(host) {
    if (estudo || carregando) return;
    if (!window.GabaritoBlocos) {   // a cena do sol ainda se monta (escondida): o vento entra quando ela avisar
      if (!painel) { painel = document.createElement("div"); painel.className = "vento-painel"; host.appendChild(painel); }
      painel.textContent = "Montando o lote em 3D…";
      return;
    }
    carregando = true;
    if (!painel) { painel = document.createElement("div"); painel.className = "vento-painel"; host.appendChild(painel); }
    painel.textContent = "Lendo os dados de vento…";
    caixa = document.createElement("div"); caixa.className = "vento-lado"; mapa.appendChild(caixa);
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = arq("vento.css"); document.head.appendChild(l);
    var s = document.createElement("script"); s.src = arq("vento.js");
    var dados = fetch(arq("vento_bh.json")).then(function (r) { if (!r.ok) throw new Error(); return r.json(); });
    var js = new Promise(function (ok, erro) { s.onload = ok; s.onerror = erro; document.head.appendChild(s); });
    Promise.all([dados, js]).then(function (r) {
      painel.textContent = "";
      var q = window.GabaritoBlocos;
      estudo = window.GabaritoVentoAtual = window.GabaritoVento.montar({ painel: painel, mapa: caixa }, { dados: r[0], lote: q.lote, predios: q.predios });
    }).catch(function () { painel.textContent = "Não consegui carregar o estudo de vento."; caixa.remove(); carregando = false; });
  }
  document.addEventListener("gab:blocos", function () {
    ligar();
    var host = hostEst(), b = host && host.querySelector('.estudo-tipos [data-estudo="vento"]');
    if (b && b.getAttribute("aria-pressed") === "true") montar(host);   // escolheram o vento antes de a cena ficar pronta
  });
  document.addEventListener("gabarito-cena", ligar);
  document.addEventListener("gab:estudo-cena", ligar);
})();

/* Transparência: um "i" ao lado de cada título das abas novas, dizendo de onde veio e o que não diz. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha");
  if (!ficha) return;
  var CTM = "Contorno e área: Cadastro Técnico Municipal (Prefeitura de BH), cópia de julho/2026.";
  var PREDIOS = "Contornos dos prédios: Overture Maps (OpenStreetMap, Google e Microsoft). Altura: medição da Prefeitura (2015), OpenStreetMap ou estimativa pelo IPTU; sem nenhuma delas, 2 andares. É ilustração do entorno, não levantamento.";
  var ITBI = "Guias de ITBI quitadas, Portal de Dados Abertos da Prefeitura (CC BY), até novembro/2026, agrupadas por bairro pelo Gabarito. É a base de cálculo do imposto, não preço de venda nem avaliação. Com poucas compras, fica sem número.";
  var VENTO = "Medições do aeroporto da Pampulha (SBBH), 2016 a 2025, arquivo da Iowa State University. O desenho do ar é ilustração nossa, não simulação: relevo e canal das ruas não entram.";
  var regras = [
    [".aba-mercado .mkf section:nth-of-type(1) h3", ITBI],
    [".aba-mercado .mkf section:nth-of-type(n+2):nth-of-type(-n+4) h3", ITBI + " Apartamento e casa usam a área construída do cadastro."],
    [".aba-mercado .mkf section:nth-of-type(5) h3", "Projetos aprovados (até novembro/2026) e habite-se (até outubro/2026), Dados Abertos da Prefeitura (CC BY), somados por bairro pelo Gabarito. Aprovado não quer dizer construído."],
    [".aba-estudar .sol-painel .est-cab h3", "Conta do Gabarito: posição do sol calculada para Belo Horizonte na data e na hora escolhidas, e as sombras dos prédios e do terreno. Árvores, telhados, muros e obras depois de 2015 não entram. Não é laudo de insolação."],
    [".aba-estudar .sol-painel legend", function (t) {
      if (/Carta/.test(t)) return "Projeção estereográfica calculada pelo Gabarito para a latitude deste lote, em hora solar. A sombra vem dos contornos e alturas aproximados dos vizinhos (ver Prédios ao redor); relevo, árvores e o seu próprio prédio além da fachada escolhida não entram. A fachada é suposta na divisa, sem recuo. Não é laudo de insolação.";
      if (/Prédios/.test(t)) return PREDIOS + " Terreno: curvas de nível da Prefeitura.";
      if (/Altura/.test(t)) return "O volume é conta do Gabarito sobre os afastamentos da Lei 11.181/19 (Anexo XII) e os tetos conhecidos deste lote. Não é projeto nem aprovação: confira na aba A lei.";
      if (/Horas/.test(t)) return "Conta do Gabarito: posição do sol calculada para a data, sombras dos prédios e do terreno. Árvores, telhados, muros e obras depois de 2015 não entram.";
      if (/Baixar/.test(t)) return "As imagens saem deste mesmo modelo, com as mesmas limitações. Não substituem estudo de insolação assinado.";
      return "Posição do sol calculada para Belo Horizonte na data e hora escolhidas.";
    }],
    [".aba-estudar .vt-painel h3, .aba-estudar .vt-painel h4, .aba-estudar .vt-painel legend", VENTO],
    [".aba-estudar .viab-sec h3", "Conta do Gabarito com os parâmetros da Lei 11.181/19 (Anexo XII: afastamentos nas tabelas 3 e 4, CA e quota na 10, TO e TP na 11) sobre o contorno do lote no Cadastro Técnico, e os tetos de altura desta ficha. O pé-direito é suposição sua. Estimativa preliminar: não substitui responsável técnico nem a consulta oficial à Prefeitura."],
    ['[data-painel="dxf"] h3', CTM + " Envelope, projeção e faixa permeável são contas do Gabarito. Construções: foto aérea de 2015 da Prefeitura."],
    ['[data-painel="entorno"] h3', PREDIOS + " Terreno: curvas de nível da Prefeitura. Ruas: OpenStreetMap."],
    ['[data-painel="sol"] h3', "Imagens do estudo de sol: modelo do Gabarito com prédios e terreno (ver o estudo). Não substituem estudo assinado."]
  ];
  /* o mesmo "i" e a mesma janela da aba A lei (abas.js) */
  function por(titulo, texto) {
    if (titulo.querySelector(".fontes-btn")) return;
    var p = document.createElement("p"); p.textContent = texto;
    titulo.insertAdjacentHTML("beforeend", window.GabaritoI(titulo.textContent.trim(), p.outerHTML));
  }
  function decorar() {
    regras.forEach(function (r) {
      ficha.querySelectorAll(r[0]).forEach(function (t) { por(t, typeof r[1] === "function" ? r[1](t.textContent) : r[1]); });
    });
  }
  var marcado = 0;
  /* só quando entra um título novo (h3/h4/legend): texto que muda a cada quadro (sliders do sol) não refaz a varredura */
  function temTitulo(rs) { return rs.some(function (r) { return [].some.call(r.addedNodes, function (n) { return n.nodeType === 1 && (/^(H3|H4|LEGEND)$/.test(n.tagName) || (n.querySelector && n.querySelector("h3, h4, legend"))); }); }); }
  new MutationObserver(function (rs) { if (!temTitulo(rs)) return; if (!marcado) marcado = requestAnimationFrame(function () { marcado = 0; decorar(); }); }).observe(ficha, { childList: true, subtree: true });
  decorar();
})();

/* Estudos: um só lugar para baixar (botão sempre à vista no pé da aba) e um aviso de carregando em cima do mapa enquanto o
   estudo escolhido não está desenhado. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), mapa = document.getElementById("mapa-lote"), aba = ficha && ficha.querySelector(":scope > .aba-estudar");
  if (!aba || !mapa) return;
  var qual = "sol", menuAberto = false, relogio = 0, carga = null, desde = 0;
  var NOMES = { viab: "Viabilidade", sol: "Sol e sombra", vento: "Vento" };
  var barra = document.createElement("div"); barra.className = "ebx";
  barra.innerHTML = '<div class="ebx-menu" id="ebx-menu"><div><p data-titulo></p><div data-itens></div></div></div>' +
    '<button type="button" class="ebx-botao" aria-expanded="false" aria-controls="ebx-menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0l-4-4m4 4l4-4M5 20h14"/></svg><span>Baixar este estudo</span></button>';
  aba.appendChild(barra);
  var botao = barra.querySelector(".ebx-botao"), menu = barra.querySelector(".ebx-menu"), itens = barra.querySelector("[data-itens]"), lista = "";

  function doSol(tipo) { return ficha.querySelector(tipo === "video" ? ".aba-estudar [data-video]" : '.aba-estudar [data-baixar="' + tipo + '"]'); }
  function dxf() { return document.getElementById("baixar-dxf") || document.getElementById("baixar-dxf-mapa"); }
  /* o que o estudo aberto sabe entregar: [chave, nome, explicação, pronto] */
  function opcoes() {
    if (qual === "sol") {
      var v = doSol("video"), pronto = !!mapa.querySelector(".sol-lado .sol-tela") && (mapa.querySelector(".sol-lado [data-carregando]") || {}).hidden === true;
      var l = [["1", "Esta vista", "Imagem PNG", pronto], ["dia", "O dia", "PNG: 9h, 12h e 15h", pronto], ["ano", "O ano", "PNG: junho, março e dezembro", pronto]];
      if (v && !v.hidden) l.push(["video", "Vídeo do dia", "Das 6h às 18h", pronto]);
      l.forEach(function (o) { var b = doSol(o[0]); if (b && (b.pronto || /Gravando|não gravou/.test(b.textContent))) o[1] = b.textContent; });
      return l;
    }
    if (qual === "vento") return [["vento", "Esta vista", "Imagem PNG", !!mapa.querySelector(".vento-lado[data-pronto]")]];
    var lv = [["quadro", "Quadro do estudo", "Imagem PNG", !!(window.GabaritoViab && window.GabaritoViab.ultimo)]];
    if (dxf()) lv.push(["dxf", "Lote em DXF, para o CAD", "Lote e, quando há, envelope e projeção", true]);
    return lv;
  }
  function pintar() {
    var l = opcoes(), chave = qual + JSON.stringify(l);
    if (chave === lista) return;
    lista = chave;
    barra.querySelector("[data-titulo]").textContent = NOMES[qual];
    itens.textContent = "";
    if (!l.length) { var p = document.createElement("small"); p.textContent = "Este lote não tem arquivo deste estudo."; itens.appendChild(p); }
    l.forEach(function (o) {
      var b = document.createElement("button"), n = document.createElement("b"), s = document.createElement("span");
      b.type = "button"; b.disabled = !o[3]; n.textContent = o[1]; s.textContent = o[3] ? o[2] : "Montando o 3D…"; b.appendChild(n); b.appendChild(s); if (!o[3] && o[0] === "quadro") s.textContent = "Calculando…";
      b.addEventListener("click", function () { baixar(o[0]); });
      itens.appendChild(b);
    });
  }
  function baixar(k) {
    try { if (window.gtag) window.gtag("event", "estudo_baixar", { tipo: k }); } catch (e) {}
    if (k === "dxf") { abrir(false); dxf().click(); return; }
    if (k === "vento" || k === "quadro") {
      var h = k === "vento" ? window.GabaritoVentoAtual : window.GabaritoViab;
      if (h) h.png(function (blob, nome) {
        if (window.GabaritoEntregar) return window.GabaritoEntregar(blob, nome);
        var a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
      });
      return;
    }
    var alvo = doSol(k); if (alvo) alvo.click();
  }
  function abrir(on) {
    menuAberto = on;
    clearInterval(relogio);
    if (on) { lista = ""; pintar(); relogio = setInterval(pintar, 300); }
    barra.classList.toggle("aberto", on); botao.setAttribute("aria-expanded", on);
  }
  botao.addEventListener("click", function () { barra.classList.remove("apontado"); abrir(!menuAberto); });
  document.addEventListener("click", function (e) { if (menuAberto && e.isTrusted && !barra.contains(e.target)) abrir(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && menuAberto) { abrir(false); botao.focus(); } });
  document.addEventListener("gab:estudo", function (e) { qual = e.detail; if (menuAberto) { lista = ""; pintar(); } vigiar(); });

  /* aba Baixar -> Estudos: leva até aqui e mostra onde está o botão */
  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest("[data-ir-estudos]")) return;
    var b = ficha.querySelector('.abas [data-aba="estudar"]');
    if (window.gabEscolherEstudo) window.gabEscolherEstudo("sol");
    b.click(); try { b.focus({ preventScroll: true }); } catch (x) {}
    setTimeout(function () {
      barra.classList.remove("apontado"); void barra.offsetWidth; barra.classList.add("apontado");
      try { botao.focus({ preventScroll: true }); } catch (x) {}
      setTimeout(function () { barra.classList.remove("apontado"); }, 4200);
    }, 1100);
  });

  /* ---------- carregando, sobre o mapa ---------- */
  function desenhado() {
    if (mapa.classList.contains("mapa-falhou")) return true;
    if (qual === "viab") return !!aba.querySelector(".viab-painel") && !aba.querySelector(".viab-espera[role=status]") && !!window.GabaritoCena && !mapa.classList.contains("voando");
    if (qual === "vento") return !!mapa.querySelector(".vento-lado[data-pronto]");
    var c = mapa.querySelector(".sol-lado [data-carregando]");
    return !!c && (c.hidden || /^Não/.test(c.textContent)) && !mapa.classList.contains("voando");
  }
  var olho = 0;
  function mostrar(on) {
    if (!carga) {
      if (!on) return;
      carga = document.createElement("div"); carga.className = "estudo-carga"; carga.setAttribute("role", "status");
      carga.innerHTML = "<i></i><span></span>"; mapa.appendChild(carga); void carga.offsetWidth;
    }
    if (on) {
      carga.lastChild.textContent = "Carregando " + (qual === "viab" ? "a viabilidade" : qual === "sol" ? "o sol" : "o vento") + "…";
      var f = document.documentElement.classList.contains("lado") ? Math.max(0, ficha.offsetLeft + ficha.offsetWidth - mapa.getBoundingClientRect().left) : 0;
      carga.style.left = "calc(50% + " + f / 2 + "px)";
    }
    carga.classList.toggle("on", on);
  }
  function vigiar() {
    clearInterval(olho); desde = Date.now();
    function ver() {
      var na = ficha.getAttribute("data-aba") === "estudar", ok = !na || desenhado() || Date.now() - desde > 45000;
      mostrar(!ok);
      if (ok && Date.now() - desde > 600) clearInterval(olho);
    }
    ver(); olho = setInterval(ver, 200);
  }
  new MutationObserver(function () { if (ficha.getAttribute("data-aba") === "estudar") vigiar(); else { abrir(false); mostrar(false); } })
    .observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  if (ficha.getAttribute("data-aba") === "estudar") vigiar();
})();
