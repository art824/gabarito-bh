(function () {
  "use strict";
  var hero = document.querySelector(".h4x"); if (!hero || !window.HeroCenas || !window.Maquete) return;
  var tela = hero.querySelector(".h4x-tela"), palco = hero.querySelector(".h4x-palco");
  var niveis = [].slice.call(hero.querySelectorAll(".h4x-nivel")), links = [].slice.call(hero.querySelectorAll(".h4x-nivel a"));
  var nivel = -1, topo = 0, altura = 700;
  function mede() {
    var nav = document.querySelector("nav"), barra = document.querySelector(".hversoes");
    var n = nav ? (nav.closest("header:not(.hero)") || nav) : null, p = n ? getComputedStyle(n).position : "";
    topo = /fixed|sticky/.test(p) ? n.offsetHeight : 0;
    var antes = Math.max(topo, hero.getBoundingClientRect().top + window.scrollY);
    altura = Math.max(window.innerWidth < 760 ? 640 : 600, window.innerHeight - antes - (barra ? barra.offsetHeight : 0));
    hero.style.setProperty("--h4-topo", topo + "px"); hero.style.setProperty("--h4-h", altura + "px");
  }
  mede();
  var cenas = window.HeroCenas(palco, {
    livre: function (W, H, k) {
      var r = tela.getBoundingClientRect(), t = hero.querySelector(".h4x-topo").getBoundingClientRect(), n = hero.querySelector(".h4x-escala").getBoundingClientRect();
      var a = (t.bottom - r.top + (/transporte|mercado|encontrar/.test(k) ? 56 : 20)) / H, b = (n.top - r.top - (W < 760 ? 70 : 20)) / H;
      return [W < 760 ? .12 : .24, Math.min(a, .66), W < 760 ? .88 : .8, Math.max(b, a + .2)];
    },
    aoMostrar: function (k) { links.forEach(function (a) { a.classList.toggle("em", a.dataset.k === k); }); }
  });
  function rola() {
    var total = hero.offsetHeight - altura, x = Math.max(0, Math.min(.999, (topo - hero.getBoundingClientRect().top) / total)), i = Math.floor(x * 4), dentro = x * 4 - i;
    niveis.forEach(function (n, j) { n.style.setProperty("--cheio", j < i ? 1 : j === i ? Math.max(.06, dentro).toFixed(3) : 0); });
    palco.style.setProperty("--zoom", (1 + dentro * .16).toFixed(3));   // chega perto e, na troca, a escala seguinte entra
    if (i !== nivel) { nivel = i; niveis.forEach(function (n, j) { n.classList.toggle("em", j === i); }); cenas.vai(niveis[i].dataset.cena); }
  }
  niveis.forEach(function (n, j) {
    n.querySelector("button").addEventListener("click", function () {
      window.scrollTo({ top: hero.getBoundingClientRect().top + window.scrollY - topo + (hero.offsetHeight - altura) * (j + (j ? .25 : 0)) / 4, behavior: "smooth" });
    });
  });
  window.HeroAssuntos(tela, cenas, links, true);
  addEventListener("scroll", rola, { passive: true });
  addEventListener("resize", function () { mede(); rola(); });
  rola();
})();
