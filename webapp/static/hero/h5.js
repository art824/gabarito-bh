(function () {
  "use strict";
  var hero = document.querySelector(".h5x"); if (!hero || !window.HeroCenas || !window.Maquete) return;
  var mesa = hero.querySelector(".h5x-mesa"), corte = hero.querySelector(".h5x-corte"), links = [].slice.call(hero.querySelectorAll(".h5x-pinos a"));
  function fim() { return window.innerWidth < 760 ? 36 : 27; }
  var x = 100, mexeu = false;
  function poe(v) { x = Math.max(0, Math.min(94, v)); mesa.style.setProperty("--x", x + "%"); corte.setAttribute("aria-valuenow", Math.round(x)); }
  var cenas = window.HeroCenas(hero.querySelector(".h5x-palco"), {
    livre: function (W) { return W < 760 ? [.44, .16, .94, .68] : [.46, .16, .76, .74]; },
    aoMostrar: function (k) { links.forEach(function (a) { a.classList.toggle("em", a.dataset.k === k); }); }
  });
  window.HeroAssuntos(hero, cenas, links, true);
  cenas.vai("a-ficha");
  /* o corte sai da direita e revela o 3D; depois os assuntos aparecem um a um */
  mesa.style.setProperty("--x", "94%");
  setTimeout(function () {
    var t0 = 0;
    function passo(t) { if (mexeu) return; t0 = t0 || t; var u = Math.min(1, (t - t0) / 1800), e = u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; poe(94 + (fim() - 94) * e); if (u < 1) requestAnimationFrame(passo); }
    requestAnimationFrame(passo); hero.classList.add("chegou");
  }, 1000);
  function segue(e) { var r = mesa.getBoundingClientRect(); poe((e.clientX - r.left) / r.width * 100); }
  corte.addEventListener("pointerdown", function (e) { mexeu = true; hero.classList.add("chegou"); corte.setPointerCapture(e.pointerId); segue(e); e.preventDefault(); });
  corte.addEventListener("pointermove", function (e) { if (corte.hasPointerCapture(e.pointerId)) segue(e); });
  corte.addEventListener("keydown", function (e) { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { mexeu = true; hero.classList.add("chegou"); poe(x + (e.key === "ArrowLeft" ? -5 : 5)); e.preventDefault(); } });
})();
