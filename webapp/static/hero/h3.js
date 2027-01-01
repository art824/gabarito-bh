(function () {
  "use strict";
  var hero = document.querySelector(".h3x"); if (!hero || !window.HeroCenas || !window.Maquete) return;
  var leque = hero.querySelector(".h3x-leque"), links = [].slice.call(leque.querySelectorAll("a"));
  var cenas = window.HeroCenas(hero.querySelector(".h3x-palco"), {
    livre: function (W, H, k) {   // o 3D aparece no vão entre a busca e as folhas
      var r = hero.getBoundingClientRect(), m = hero.querySelector(".h3x-meio").getBoundingClientRect();
      var a = (m.top - r.top) / H, b = (m.bottom - r.top) / H; return [.14, Math.min(a, .7), .86, Math.max(b, a + .2)];
    },
    aoMostrar: function (k) { links.forEach(function (a) { a.classList.toggle("em", a.dataset.k === k); if (a.dataset.k === k && window.innerWidth < 760) leque.scrollTo({ left: a.offsetLeft - 16, behavior: "smooth" }); }); }
  });
  /* as folhas nascem empilhadas como uma ficha só, no meio, e se abrem */
  function empilha() {
    if (window.innerWidth < 760) return;
    var c = leque.getBoundingClientRect();
    links.forEach(function (a, i) { a.style.transform = ""; var q = a.getBoundingClientRect();
      a.style.transform = "translate(" + (c.left + c.width / 2 - q.left - q.width / 2 + i * 3) + "px," + (c.top + c.height / 2 - q.top - q.height / 2 - i * 3) + "px)"; a.style.zIndex = 10 - i; });
    leque.classList.add("pilha");
  }
  empilha();
  setTimeout(function () { leque.classList.add("abre"); leque.classList.remove("pilha"); links.forEach(function (a) { a.style.transform = ""; }); setTimeout(function () { leque.classList.remove("abre"); links.forEach(function (a) { a.style.zIndex = ""; }); }, 1800); }, 1100);
  window.HeroAssuntos(hero, cenas, links);
})();
