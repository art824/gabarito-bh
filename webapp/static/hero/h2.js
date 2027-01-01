(function () {
  "use strict";
  var hero = document.querySelector(".h2x"); if (!hero || !window.HeroCenas || !window.Maquete) return;
  var links = [].slice.call(hero.querySelectorAll(".h2x-sumario a"));
  var cenas = window.HeroCenas(hero.querySelector(".h2x-palco"), {
    livre: function (W) { return W < 500 ? [.12, .34, .88, .9] : [.2, .26, .84, .86]; },
    aoMostrar: function (k) { links.forEach(function (a) { a.classList.toggle("em", a.dataset.k === k); }); }
  });
  window.HeroAssuntos(hero, cenas, links);
})();
