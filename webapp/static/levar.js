/* Aba "Levar": um item por vez. A prévia aparece no palco, em cima (palco.js ouve "gab:levar" e, para o link, pede
   GabaritoLevar.previa). Os botões de ação são os de sempre (data-abre-cad, data-abre-3d, data-copiar,
   data-abre-sol): aqui só levamos a escolha da pessoa para dentro da janela que eles abrem. A ficha não se baixa nem se imprime. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), caixa = ficha && ficha.querySelector(".levar");
  if (!caixa) return;

  var abas = [].slice.call(caixa.querySelectorAll("[data-levar]"));
  var paineis = caixa.querySelector(".levar-paineis");
  var item = caixa.getAttribute("data-item");
  var soContorno = caixa.hasAttribute("data-so-contorno");

  function limpo(t) { return (t || "").replace(/\s+/g, " ").trim(); }
  function cria(tag, classe, texto, pai) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto) e.textContent = texto;
    if (pai) pai.appendChild(e);
    return e;
  }
  function painel(nome) { return caixa.querySelector('[data-painel="' + nome + '"]'); }
  function marcado(b) { return b.getAttribute("aria-pressed") === "true"; }
  function chaves(nome, atributo) {
    var p = painel(nome), out = {};
    if (p) p.querySelectorAll(".levar-chave[" + atributo + "]").forEach(function (b) { out[b.getAttribute(atributo)] = marcado(b) && !b.disabled; });
    return out;
  }
  function escolhaSeg(g) {
    var b = caixa.querySelector('[data-g="' + g + '"] [aria-pressed="true"]');
    return b ? b.getAttribute("data-v") : null;
  }

  /* ---------- o que o palco precisa saber ---------- */
  function detalhe() {
    var op = {};
    if (item === "dxf") op.camadas = chaves("dxf", "data-camada");
    if (item === "entorno") {
      op.camadas = chaves("entorno", "data-k");
      op.raio = +escolhaSeg("raio");
      op.forma = escolhaSeg("forma");
      op.giro = op.forma === "quadrado" ? window.GabaritoGiro || 0 : 0;
    }
    return { item: item, opcoes: op };
  }
  function avisar() { document.dispatchEvent(new CustomEvent("gab:levar", { detail: detalhe() })); }

  /* ---------- trocar de item ---------- */
  function escolher(nome, gesto) {
    if (!painel(nome)) return;
    var antes = paineis.offsetHeight;
    item = nome;
    caixa.setAttribute("data-item", nome);
    abas.forEach(function (b) {
      var on = b.getAttribute("data-levar") === nome;
      b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1;
    });
    caixa.querySelectorAll("[data-painel]").forEach(function (p) { p.classList.toggle("ativo", p.getAttribute("data-painel") === nome); });
    preparar(nome);
    /* a altura acompanha o conteúdo sem pulo */
    var depois = painel(nome).offsetHeight;
    if (gesto && antes && depois && antes !== depois) {
      paineis.style.height = antes + "px";
      void paineis.offsetHeight;
      paineis.style.height = depois + "px";
      clearTimeout(paineis._t);
      paineis._t = setTimeout(function () { paineis.style.height = ""; }, 350);
    }
    avisar();
    if (gesto) try { if (window.gtag) window.gtag("event", "levar_item", { item: nome }); } catch (e) {}
  }
  abas.forEach(function (b, i) {
    b.addEventListener("click", function () { escolher(b.getAttribute("data-levar"), true); });
    b.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      var n = abas[(i + d + abas.length) % abas.length];
      n.focus(); escolher(n.getAttribute("data-levar"), true);
    });
  });

  /* ---------- DXF ---------- */
  var cad = painel("dxf");
  function alturaDoArquivo() {
    var a = document.getElementById("baixar-dxf-mapa") || document.getElementById("baixar-dxf");
    var m = a && /[?&]altura=([0-9.]+)/.exec(a.getAttribute("href"));
    return String(m ? parseFloat(m[1]) : 9).replace(".", ",") + " m";   // sem o parâmetro, o servidor usa 9 m
  }
  function dadosDesenho() {
    var el = document.getElementById("dados-estudo");
    try { return el ? JSON.parse(el.textContent).desenho_inicial || {} : {}; } catch (e) { return {}; }
  }
  (function () {   // o que este lote não tem sai apagado, em vez de prometido
    if (!cad) return;
    var d = dadosDesenho(), semExistente = !(d.existente && d.existente.length);
    cad.querySelectorAll(".levar-chave").forEach(function (b) {
      var fora = (soContorno && b.hasAttribute("data-calculo")) || (semExistente && b.getAttribute("data-camada") === "existente");
      if (!fora) return;
      b.disabled = true; b.setAttribute("aria-pressed", "false"); b.title = "Este lote não tem este item no arquivo";
    });
  })();
  function notaCad() {
    if (!cad) return;
    var c = chaves("dxf", "data-camada"), n = Object.keys(c).filter(function (k) { return c[k]; }).length;
    var nota = cad.querySelector("[data-nota-dxf]"), partes = [];
    if (!n) partes.push("Escolha ao menos uma camada.");
    else {
      if (c.envelope || c.projecao) partes.push("Calculado para " + alturaDoArquivo() + " de altura.");
      if (c.permeavel) partes.push("A faixa permeável só sai quando a ficha a calcula.");
      if (soContorno) partes.push("Itens apagados não estão no arquivo deste lote.");
    }
    nota.textContent = partes.join(" ");
    cad.querySelector("[data-abre-cad]").disabled = !n;
  }

  /* ---------- chaves e escolhas ---------- */
  caixa.querySelectorAll(".levar-chave").forEach(function (b) {
    b.addEventListener("click", function () {
      b.setAttribute("aria-pressed", !marcado(b));
      notaCad(); travas(); avisar();
    });
  });
  caixa.querySelectorAll(".levar-seg button").forEach(function (b) {
    b.addEventListener("click", function () {
      b.parentNode.querySelectorAll("button").forEach(function (o) { o.setAttribute("aria-pressed", o === b); });
      if (b.parentNode.getAttribute("data-g") === "forma") mostrarGiro();
      if (b.parentNode.getAttribute("data-g") !== "formato") avisar();   // o formato não muda o desenho
    });
  });
  /* o quadrado gira: o controle só aparece com a borda quadrada, e o 3D acompanha enquanto se arrasta */
  var giro = caixa.querySelector(".levar-giro");
  function mostrarGiro() { if (giro) giro.classList.toggle("on", escolhaSeg("forma") === "quadrado"); }
  if (giro) giro.querySelector("input").addEventListener("input", function () {
    window.GabaritoGiro = +this.value; giro.querySelector("output").textContent = this.value + "°"; avisar();
  });
  function travas() {
    var p = painel("entorno"), botao = p && p.querySelector("[data-abre-3d]"), c = chaves("entorno", "data-k");
    if (botao && pronto3d) botao.disabled = !(c.lote || c.predios || c.terreno || c.ruas);
  }

  /* os botões 3D e sol nascem desligados; quem liga é o mapa-exportar.js */
  var pronto3d = false, botao3d = painel("entorno") && painel("entorno").querySelector("[data-abre-3d]");
  if (botao3d) {
    var olhar = new MutationObserver(function () {
      if (botao3d.disabled || pronto3d) return;
      pronto3d = true; olhar.disconnect(); travas();
    });
    olhar.observe(botao3d, { attributes: true, attributeFilter: ["disabled"] });
    if (!botao3d.disabled) pronto3d = true;
    /* é o item que abre a aba: botão apagado sem explicação parece defeito */
    if (!pronto3d) {
      var rotulo = botao3d.textContent;
      botao3d.textContent = "Carregando o 3D…";
      var demora = setTimeout(function () { botao3d.textContent = "O 3D não carregou"; }, 25000);
      new MutationObserver(function (m, o) {
        if (botao3d.disabled && !pronto3d) return;
        clearTimeout(demora); botao3d.textContent = rotulo; o.disconnect();
      }).observe(botao3d, { attributes: true, attributeFilter: ["disabled"] });
    }
  }

  /* depois que a janela de sempre abre, marca nela o que a pessoa já escolheu aqui */
  function naJanelaCad() {
    var j = document.getElementById("popup-cad");
    if (!j) return;
    var mudou = null;
    cad.querySelectorAll(".levar-chave").forEach(function (b) {
      var x = j.querySelector('input[data-c="' + b.getAttribute("data-cad") + '"]');
      if (!x || x.disabled || x.checked === (marcado(b) && !b.disabled)) return;
      x.checked = marcado(b) && !b.disabled; mudou = x;
    });
    if (mudou) mudou.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function naJanela3d() {
    var j = document.getElementById("painel-3d");
    if (!j) return;
    var c = chaves("entorno", "data-k");
    Object.keys(c).forEach(function (k) {
      var x = j.querySelector('input[data-k="' + k + '"]');
      if (x && !x.disabled && x.checked !== c[k]) x.click();
    });
    ["raio", "forma", "formato"].forEach(function (g) {
      var x = j.querySelector('[data-g="' + g + '"] button[data-v="' + escolhaSeg(g) + '"]');
      if (x && !x.classList.contains("on")) x.click();
    });
  }
  if (cad) cad.querySelector("[data-abre-cad]").addEventListener("click", function () { setTimeout(naJanelaCad, 0); });
  if (botao3d) botao3d.addEventListener("click", function () { setTimeout(naJanela3d, 0); });

  /* ---------- link: texto do painel ---------- */
  function urlDaFicha() {
    var b = document.getElementById("copiar-link");
    return b ? location.origin + b.getAttribute("data-permalink") : location.href.split("#")[0];
  }
  function preparar(nome) {
    if (nome === "dxf") notaCad();
    if (nome === "link") painel("link").querySelector("[data-url]").textContent = urlDaFicha().replace(/^https?:\/\//, "");
  }

  /* ---------- miniatura do link ---------- */
  function meta(nome) { var m = document.querySelector('meta[property="og:' + nome + '"]'); return m ? m.content : ""; }
  function miniLink() {
    var raiz = cria("figure", "lv-mini lv-mini-link"), cartao = cria("div", "lv-cartao", "", raiz);
    var img = cria("img", "", "", cartao);
    /* a mesma imagem do site, servida daqui */
    img.src = (meta("image") || "/static/og-gabarito.png").replace(/^https?:\/\/[^/]+/, "");
    img.alt = ""; img.width = 1200; img.height = 630;
    var txt = cria("div", "lv-c-txt", "", cartao);
    cria("b", "", meta("title") || document.title, txt);
    cria("p", "", meta("description"), txt);
    cria("small", "", location.host, txt);
    var url = cria("div", "lv-c-url", "", raiz);      // o endereço só quebra depois de "/", "?" ou "&": nunca no meio de um número
    urlDaFicha().replace(/^https?:\/\//, "").match(/[^\/?&]*[\/?&]|[^\/?&]+/g).forEach(function (t) { url.appendChild(document.createTextNode(t)); url.appendChild(document.createElement("wbr")); });
    cria("figcaption", "", "Em aplicativos de mensagem o cartão costuma ser assim: imagem e título são os do site, o link é o deste lote.", raiz);
    return raiz;
  }
  window.GabaritoLevar = {
    previa: function (nome) { return nome === "link" ? miniLink() : null; },
    estado: detalhe
  };

  /* ---------- entrar na aba: repete a escolha para o palco ---------- */
  var ultimo = 0;
  function aoEntrar() {
    if (ficha.getAttribute("data-aba") !== "levar") return;
    if (Date.now() - ultimo < 50) return;   // o observador e o "gab:pede-levar" chegam juntos
    ultimo = Date.now();
    preparar(item); avisar();
  }
  document.addEventListener("gab:pede-levar", function () { ultimo = Date.now(); preparar(item); avisar(); });
  new MutationObserver(aoEntrar).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });

  escolher(item, false);
})();
