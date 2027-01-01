(function () {
  "use strict";
  var hero = document.querySelector(".h1x"); if (!hero || !window.HeroCenas || !window.Maquete) return;
  var links = [].slice.call(hero.querySelectorAll(".h1x-trilho a"));
  var cenas = window.HeroCenas(hero.querySelector(".h1x-palco"), {
    livre: function (W, H, k) {   // o lote fica na faixa entre a busca e os assuntos
      var r = hero.getBoundingClientRect(), t = hero.querySelector(".h1x-topo").getBoundingClientRect(), n = hero.querySelector(".h1x-trilho").getBoundingClientRect();
      var a = (t.bottom - r.top + (/transporte|mercado|encontrar/.test(k) ? 40 : 16)) / H, b = (n.top - r.top - (W < 760 ? 110 : 14)) / H;
      if (W >= 760) return [.27, a, .77, Math.max(a + .25, b)];
      var pe = hero.querySelector(".h1x-pe").getBoundingClientRect();   // celular: o lote fica entre a busca e o bloco de baixo
      return [.14, a, .86, Math.max(a + .2, (pe.top - r.top - 30) / H)];
    },
    aoMostrar: function (k) { atual = k; links.forEach(function (a) { a.classList.toggle("em", a.dataset.k === k); }); marca(k); }
  });
  var celular = window.matchMedia("(max-width: 760px)"), atual = links[0].dataset.k;
  var cel1 = hero.classList.contains("cel1"), cel3 = hero.classList.contains("cel3");
  var trilho = hero.querySelector(".h1x-trilho"), ver = hero.querySelector(".h1x-ver"), passo = hero.querySelector(".h1x-passo");
  function nome(a) { return a.querySelector("b").textContent; }
  function marca(k) {
    var i = links.findIndex(function (a) { return a.dataset.k === k; }), a = links[i]; if (!a) return;
    ver.textContent = "Ver " + nome(a) + " \u2193";
    passo.querySelector("b").textContent = nome(a); passo.querySelector("span").textContent = a.querySelector("span").textContent;
    passo.querySelector("i").innerHTML = links.map(function (_, j) { return "<u" + (j === i ? ' class="em"' : "") + "></u>"; }).join("");
    if (cel1 && celular.matches) trilho.scrollTo({ left: a.offsetLeft - (trilho.clientWidth - a.offsetWidth) / 2, behavior: "smooth" });   // só o trilho anda, a página não
  }
  var api = window.HeroAssuntos(hero, cenas, links, false, function () { return cel1 && celular.matches; });
  ver.addEventListener("click", function () { api.vaiAte(atual); });
  function anda(d) { var i = links.findIndex(function (a) { return a.dataset.k === atual; }); api.segura(); cenas.vai(links[(i + d + links.length) % links.length].dataset.k); }
  hero.querySelector(".h1x-ant").addEventListener("click", function () { anda(-1); });
  hero.querySelector(".h1x-prox").addEventListener("click", function () { anda(1); });
  if (cel3) {   // deslizar o dedo sobre o mapa troca o assunto
    var palco = hero.querySelector(".h1x-palco"), x0 = null, y0 = 0;
    palco.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    palco.addEventListener("touchend", function (e) { if (x0 === null || !celular.matches) return; var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) anda(dx < 0 ? 1 : -1); }, { passive: true });
  }
})();
