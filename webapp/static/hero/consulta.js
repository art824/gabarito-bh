/* /consulta sem lote: uma cena só, parada no assunto pedido; a busca leva para a aba desse assunto. */
(function () {
  "use strict";
  var hero = document.querySelector(".csx"); if (!hero) return;
  if (window.HeroCenas && window.Maquete) {
    window.HeroCenas(hero.querySelector(".csx-palco"), {
      livre: function (W, H, k) {   // o lote fica entre a busca e o número do exemplo
        var r = hero.getBoundingClientRect(), t = hero.querySelector(".csx-topo").getBoundingClientRect(), pe = hero.querySelector(".csx-pe").getBoundingClientRect();
        var a = (t.bottom - r.top + (/transporte|mercado/.test(k) ? 30 : 12)) / H, b = (pe.top - r.top - (W < 760 ? 34 : 0)) / H;
        return [W < 760 ? .12 : .27, a, W < 760 ? .88 : .77, Math.max(a + .18, b)];
      }
    }).vai(hero.dataset.ver);
  }
  var campo = document.querySelector("#busca-input:not([hidden]), #busca-indice:not([hidden])");
  if (campo && window.matchMedia("(hover: hover)").matches) campo.focus({ preventScroll: true });
  /* abas.js lê "gab-aba" quando a ficha abre; sem assunto, a ficha abre como sempre */
  var form = hero.querySelector("form");
  form.addEventListener("submit", function () {
    try {
      var aba = hero.dataset.abaDestino;
      if (aba) sessionStorage.setItem("gab-aba", JSON.stringify({ aba: aba, t: Date.now() })); else sessionStorage.removeItem("gab-aba");
    } catch (e) {}
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted) { var b = form.querySelector('[type="submit"]'); b.disabled = false; b.textContent = "Consultar"; } });
})();
