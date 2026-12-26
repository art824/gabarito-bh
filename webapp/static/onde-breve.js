/* "Explorar a cidade" em breve: a página aparece inteira (mapa, perguntas, números), mas usar (escolher regra, buscar
   bairro, tocar no mapa) mostra o aviso. ?liberar=1 libera neste aparelho (script.js). Carregado antes dos outros scripts
   da página para os ouvintes de captura chegarem primeiro. */
(function () {
  "use strict";
  var liberado = false;
  try {
    var q = new URLSearchParams(location.search).get("liberar");
    liberado = q === "1" || (q !== "0" && localStorage.getItem("gab_liberado") === "1");
  } catch (e) { /* fica fechado */ }
  if (liberado) return;
  if (location.hash) (window.gabReplace || history.replaceState.bind(history))(history.state, "", location.pathname);   // link com pergunta pronta abre sem aplicar

  /* o que continua funcionando: topo, rodapé, avisos, abas do painel, recolher, créditos e os controles do mapa */
  var LIVRE = "nav, footer, .modal-fundo, .doacao-popup, #v6-abas, [role=tablist], [role=tab], [data-aba-ir], .fr-info, #v6-alca, summary, a[href], .maplibregl-ctrl, [data-livre]";
  function alvo(e) {
    var t = e.target;
    if (!t || !t.closest || !t.closest("#v6-painel, #v6-mapa, .onde-tela main") || t.closest(LIVRE)) return null;
    if (t.closest("#v6-mapa")) return t;
    return t.closest("button, input, select, textarea, label, [role=button], [tabindex]");
  }
  function barrar(e) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (window.GabaritoEmBreve) window.GabaritoEmBreve("A busca na cidade", "busca_reversa");
  }
  var ini = null;
  window.addEventListener("pointerdown", function (e) { ini = [e.clientX, e.clientY]; }, true);
  window.addEventListener("click", function (e) {
    if (!alvo(e)) return;
    if (ini && e.detail && Math.hypot(e.clientX - ini[0], e.clientY - ini[1]) > 8) { e.stopImmediatePropagation(); return; }   // só girou o mapa
    barrar(e);
  }, true);
  window.addEventListener("dblclick", function (e) { if (alvo(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  window.addEventListener("focusin", function (e) {
    var t = e.target;
    if (t && t.matches && t.matches("input, textarea, select") && alvo(e)) { t.blur(); barrar(e); }
  }, true);
  window.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && alvo(e)) barrar(e); }, true);
})();
