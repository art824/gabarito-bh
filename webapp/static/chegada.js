/* Chegada ao lote, parte 1 (qualquer página com busca): ao clicar em "Consultar", a tela se cobre NA HORA com um mapa de
   Belo Horizonte visto de longe, que já começa a descer devagar enquanto a ficha é calculada; embaixo, o aviso de consulta.

   Na página inicial o mapa é montado em segundo plano logo depois de a página carregar (escondido), para o clique não esperar
   nada. Na ficha (que já tem o mapa dela) ele nasce no clique.

   A parte 2 está em mapa.js (página da ficha): a página nova abre com o mesmo mapa e a mesma câmera, continua descendo até o
   lote, acelera se a ficha e o 3D ficarem prontos antes, e a ficha sobe de baixo. A câmera passa de uma página para a outra
   pelo sessionStorage ("gab-chegada"). O mapa nunca fica parado: se a espera é longa, a descida só continua mais devagar.

   É enfeite: qualquer falha (sem WebGL, economia de dados, aparelho fraco, biblioteca que não carrega) cai no aviso de
   carregamento de sempre ou, no pior caso, numa tela lisa com o texto "Consultando o lote…". */
(function () {
  "use strict";

  var LIB_JS = "/static/vendor/maplibre-gl.js?v=4.7.1";
  var LIB_CSS = "/static/vendor/maplibre-gl.css?v=4.7.1";
  var ESTILO = "https://tiles.openfreemap.org/styles/positron";
  var CENTRO_BH = [-43.9386, -19.9208];
  var ZOOM_INICIAL = 10.2;
  var ZOOM_DESCIDA = 2.4, DURACAO_DESCIDA_MS = 40000;     // 0,06 níveis por segundo: devagar, mas sempre se mexendo
  var ativa = false, mapa = null, cobertura = null, estiloPronto = false, correndo = false, libPedida = false, preparada = false;

  function leve() {
    var rede = navigator.connection;
    if (rede && (rede.saveData || /^(slow-)?2g$/.test(rede.effectiveType || ""))) return true;
    if (navigator.deviceMemory && navigator.deviceMemory <= 1) return true;
    return false;
  }

  function escuro() { return document.documentElement.getAttribute("data-tema") === "escuro"; }

  /* mesmas cores que mapa.js dá ao fundo (claro: papel; escuro: azul-tinta), para as duas páginas parecerem o mesmo mapa */
  function tingir(map) {
    var noite = escuro();
    (map.getStyle().layers || []).forEach(function (c) {
      try {
        var id = c.id, t = c.type;
        if (noite) {
          if (t === "background") map.setPaintProperty(id, "background-color", "#141414");
          else if (t === "fill" && /water/.test(id)) map.setPaintProperty(id, "fill-color", "#202325");
          else if (t === "fill" && /building/.test(id)) map.setPaintProperty(id, "fill-color", "#1F1F1F");
          else if (t === "fill") map.setPaintProperty(id, "fill-color", "#181818");
          else if (t === "line" && /water/.test(id)) map.setPaintProperty(id, "line-color", "#202325");
          else if (t === "line" && /boundary/.test(id)) map.setPaintProperty(id, "line-color", "#454545");
          else if (t === "line") map.setPaintProperty(id, "line-color", "#3D3D3D");
          else if (t === "symbol") { map.setPaintProperty(id, "text-color", "#A9A7A0"); map.setPaintProperty(id, "text-halo-color", "#141414"); }
        } else if (t === "background") map.setPaintProperty(id, "background-color", "#F2EDE0");
        else if (t === "fill" && /water/.test(id)) map.setPaintProperty(id, "fill-color", "#D6DCD8");
        else if (t === "fill" && /landuse|park|landcover/.test(id)) map.setPaintProperty(id, "fill-opacity", 0.35);
        else if (t === "fill" && /building/.test(id)) map.setPaintProperty(id, "fill-color", "#E4DDCB");
        else if (t === "symbol") map.setPaintProperty(id, "text-color", "#5C584C");
      } catch (e) { /* camada sem essa propriedade */ }
    });
  }

  function guardar() {
    try {
      var c = mapa ? mapa.getCenter() : null;
      sessionStorage.setItem("gab-chegada", JSON.stringify({
        t: Date.now(),
        z: mapa && correndo ? mapa.getZoom() : ZOOM_INICIAL,
        c: c && correndo ? [c.lng, c.lat] : CENTRO_BH
      }));
    } catch (e) { /* sem sessionStorage: a ficha abre sem a chegada */ }
  }

  function carregarCss(href) {
    var l = document.createElement("link");
    l.rel = "stylesheet"; l.href = href; l.crossOrigin = "anonymous";
    document.head.appendChild(l);
  }

  function criarCobertura() {
    cobertura = document.createElement("div");
    cobertura.className = "chegada-home";
    cobertura.setAttribute("aria-hidden", "true");
    cobertura.innerHTML = '<div class="chegada-mapa"></div>' +
      '<div class="chegada-legenda" role="status"><span class="carregando-spinner"></span><span class="chegada-texto">Consultando o lote nas bases oficiais…</span></div>';
    document.body.appendChild(cobertura);
  }

  /* a descida lenta e constante; só começa quando a cobertura está na tela E o fundo do mapa já chegou */
  function arrancar() {
    if (!ativa || !estiloPronto || correndo || !mapa) return;
    correndo = true;
    mapa.easeTo({ zoom: ZOOM_INICIAL + ZOOM_DESCIDA, duration: DURACAO_DESCIDA_MS, easing: function (t) { return t; }, essential: true });
  }

  function montar() {
    if (!window.maplibregl || !cobertura || mapa) return;
    try {
      mapa = new maplibregl.Map({
        container: cobertura.querySelector(".chegada-mapa"), style: ESTILO,
        center: CENTRO_BH, zoom: ZOOM_INICIAL, attributionControl: false, interactive: false, fadeDuration: 150
      });
    } catch (e) { mapa = null; return; }   // sem WebGL: fica a tela lisa com o aviso
    mapa.once("style.load", function () {
      tingir(mapa);
      estiloPronto = true;
      cobertura.classList.add("com-mapa");
      arrancar();
    });
    mapa.on("error", function () { /* um ladrilho que falha não derruba a cobertura */ });
    // trocar o tema com a página aberta: refaz o fundo para a cobertura sair na cor certa
    document.addEventListener("gabarito-tema", function () {
      if (!mapa || correndo) return;
      estiloPronto = false;
      mapa.setStyle(ESTILO);
      mapa.once("style.load", function () { tingir(mapa); estiloPronto = true; arrancar(); });
    });
  }

  function pedirBiblioteca() {
    if (libPedida) return;
    libPedida = true;
    carregarCss(LIB_CSS);
    if (window.maplibregl) return montar();
    var s = document.createElement("script");
    s.src = LIB_JS; s.async = true; s.crossOrigin = "anonymous";
    s.onload = montar;
    document.head.appendChild(s);
  }

  /* página inicial: monta o mapa escondido, em segundo plano, para o clique achar tudo pronto */
  function preparar() {
    if (preparada || ativa || leve()) return;
    if (navigator.deviceMemory && navigator.deviceMemory <= 2) return;   // pouca memória: monta só no clique
    preparada = true;
    criarCobertura();
    pedirBiblioteca();
  }

  function comecar() {
    if (ativa) return true;
    if (leve()) return false;
    ativa = true;
    guardar();   // já deixa uma câmera padrão guardada, caso a página nova chegue antes do mapa estar de pé
    if (!cobertura) criarCobertura();
    cobertura.setAttribute("aria-hidden", "false");
    // na hora (sem esperar quadro de animação): força o estilo inicial e já liga a classe, a transição de opacidade pega
    void cobertura.offsetWidth;
    cobertura.classList.add("aberta");
    pedirBiblioteca();
    arrancar();
    window.addEventListener("pagehide", guardar);
    // servidor grátis dormindo: diz a verdade em vez de ficar mudo
    setTimeout(function () {
      var t = ativa && cobertura && cobertura.querySelector(".chegada-texto");
      if (t) t.textContent = "O servidor estava dormindo e está acordando. A primeira busca do dia pode levar até 1 minuto.";
    }, 25000);
    return true;
  }

  // voltar pelo histórico traz a página do cache com a cobertura ligada: desliga (o mapa escondido fica para a próxima busca)
  window.addEventListener("pageshow", function (ev) {
    if (!ev.persisted || !ativa) return;
    ativa = false; correndo = false;
    window.removeEventListener("pagehide", guardar);
    if (cobertura) { cobertura.classList.remove("aberta"); cobertura.setAttribute("aria-hidden", "true"); }
    try { if (mapa) { mapa.stop(); mapa.jumpTo({ center: CENTRO_BH, zoom: ZOOM_INICIAL }); } } catch (e) {}
    try { sessionStorage.removeItem("gab-chegada"); } catch (e) {}
    var btn = document.querySelector('.busca-hero button[type="submit"], #form-busca button[type="submit"]');
    if (btn) { btn.disabled = false; btn.textContent = "Consultar"; }
  });

  // só a página inicial prepara o mapa antes do clique
  var form = document.querySelector(".busca-hero");
  if (form) {
    form.addEventListener("focusin", preparar);
    var agendar = function () { setTimeout(preparar, 1500); };
    if (document.readyState === "complete") agendar(); else window.addEventListener("load", agendar);
  }

  window.GabaritoChegada = { comecar: comecar };
})();
