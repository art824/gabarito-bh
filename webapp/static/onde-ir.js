/* Do Explorar para um lote (ficha, estudos, baixar).
   No Explorar: o aviso aparece no mesmo instante do toque e a página já é pedida; quando o cartão do lote abre, a ficha é
   calculada adiantado no servidor. Na consulta: o aviso continua até a aba pedida estar pronta, sem passar pelo mapa. */
(function () {
  "use strict";
  var h = document.documentElement;
  var TITULO = { lei: "Abrindo a ficha", estudar: "Abrindo os estudos", levar: "Abrindo os arquivos" };

  function limpar() { h.classList.remove("gab-destino", "gab-entrando", "gab-saindo"); }

  if (location.pathname === "/consulta") {
    if (!h.classList.contains("gab-destino")) return;
    var aba = location.hash.slice(1), mexeu = false;
    ["wheel", "touchstart", "keydown", "mousedown"].forEach(function (e) { window.addEventListener(e, function () { mexeu = true; }, { once: true, passive: true }); });
    /* a ficha começa nas abas, não no campo de busca nem no mapa */
    var subir = function () {
      var f = document.querySelector(".ficha");
      if (aba !== "lei" || !f || mexeu) return;
      var nav = document.querySelector("header, .nav, nav"), folga = nav && /sticky|fixed/.test(getComputedStyle(nav).position) ? nav.offsetHeight : 0;
      window.scrollTo({ top: Math.max(0, f.getBoundingClientRect().top + window.pageYOffset - folga), behavior: "instant" });
    };
    var abrir = function () {
      h.classList.add("gab-saindo");
      setTimeout(limpar, 280);
      setTimeout(subir, 600);   // o mapa pode ter mudado de altura nesse meio tempo
    };
    subir();
    requestAnimationFrame(function () { setTimeout(abrir, 80); });   // a aba já está aberta (abas.js roda antes): o resto carrega à vista, com o aviso dele
    return;
  }

  /* ---------- no Explorar ---------- */
  var feitos = {}, relogio = 0;
  function adiantar(a) {
    var url = a && a.getAttribute("href").split("#")[0];
    if (!url || feitos[url] || (navigator.connection && navigator.connection.saveData)) return;
    feitos[url] = 1;
    // "Purpose: prefetch": o servidor não conta isso como visita (a contagem é quando a pessoa abre de fato)
    fetch(url, { headers: { Purpose: "prefetch" }, priority: "low" }).catch(function () { delete feitos[url]; });
  }
  var SEL = 'a[href^="/consulta?"]';
  ["pointerover", "touchstart", "focusin"].forEach(function (ev) {
    document.addEventListener(ev, function (e) { var a = e.target.closest && e.target.closest(SEL); if (a) adiantar(a); }, { passive: true });
  });
  new MutationObserver(function () {
    clearTimeout(relogio);
    relogio = setTimeout(function () {
      Array.prototype.some.call(document.querySelectorAll(".px-portas " + SEL), function (a) {
        if (!a.offsetParent) return false;
        adiantar(a); return true;
      });
    }, 600);
  }).observe(document.body, { childList: true, subtree: true });

  var demora = 0;
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest(SEL);
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === "_blank") return;
    var titulo = TITULO[a.hash.slice(1)] || "Abrindo o lote";
    try {
      sessionStorage.removeItem("gab-chegada"); sessionStorage.removeItem("gab-quadro");
      sessionStorage.setItem("gab-destino", JSON.stringify({ t: Date.now(), titulo: titulo }));
    } catch (er) {}
    h.setAttribute("data-destino", titulo);
    h.classList.add("gab-destino", "gab-entrando");
    demora = setTimeout(function () { h.setAttribute("data-destino", "Calculando o lote…"); }, 6000);
  });
  window.addEventListener("pageshow", function (e) {   // voltou pelo "voltar" do navegador
    if (!e.persisted) return;
    clearTimeout(demora); limpar();
  });
})();
