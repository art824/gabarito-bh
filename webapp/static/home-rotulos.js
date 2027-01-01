/* Home: textos por cima dos três vídeos (Estudos, Baixar, Explorar). O vídeo traz só a maquete; número, rótulo e
   etiquetas são HTML, no tamanho e na fonte das outras artes, acompanhando o tempo do vídeo.
     data-rotulos="home-explorar.json"  pontos presos à cena, gravados por scripts/home/video.mjs
     data-quando="8.2-19.5"             aparece nesse trecho, em segundos ("20-8" = atravessa a emenda do laço)
     data-ponto="Centro-Sul"            segue esse ponto
     data-horas="0.6,12.6,9,15"         mostra a hora: de 9h a 15h entre 0,6 e 12,6 s */
(function () {
  "use strict";
  document.querySelectorAll("video[data-rotulos]").forEach(function (v) {
    var cena = v.parentNode, D = null, pedido = 0, laco = 0;
    var itens = [].map.call(cena.querySelectorAll("[data-quando],[data-ponto],[data-horas]"), function (e) {
      return { e: e, q: (e.getAttribute("data-quando") || "").split("-").map(Number), p: e.getAttribute("data-ponto"), h: (e.getAttribute("data-horas") || "").split(",").map(Number) };
    });
    function poe() {
      var t = v.currentTime || 0;
      itens.forEach(function (i) {
        if (i.q.length === 2) {
          var on = i.q[0] < i.q[1] ? t >= i.q[0] && t < i.q[1] : t >= i.q[0] || t < i.q[1];
          if (on !== i.on) { i.on = on; i.e.classList.toggle("some", !on); }
        }
        if (i.h.length === 4) {
          var k = Math.max(0, Math.min(1, (t - i.h[0]) / (i.h[1] - i.h[0]))), h = Math.floor(i.h[2] + (i.h[3] - i.h[2]) * k + .001) + "h";
          if (h !== i.txt) i.e.textContent = i.txt = h;
        }
        var m = i.p && D && D.marcas[i.p];
        if (m) {
          var n = m.length / 2, f = t * D.fps, a = Math.floor(f) % n, b = (a + 1) % n; f -= Math.floor(f);
          i.e.style.setProperty("--x", (m[a * 2] + (m[b * 2] - m[a * 2]) * f).toFixed(2));
          i.e.style.setProperty("--y", (m[a * 2 + 1] + (m[b * 2 + 1] - m[a * 2 + 1]) * f).toFixed(2));
        }
      });
    }
    function anda() { poe(); laco = v.paused ? 0 : requestAnimationFrame(anda); }
    function busca() {
      if (pedido) return; pedido = 1;
      fetch(v.getAttribute("data-rotulos")).then(function (r) { return r.json(); }).then(function (d) { D = d; poe(); cena.classList.add("com-pontos"); }).catch(function () { pedido = 0; });
    }
    v.addEventListener("play", function () { busca(); if (!laco) laco = requestAnimationFrame(anda); });
    new IntersectionObserver(function (l, o) { if (l.some(function (x) { return x.isIntersecting; })) { busca(); o.disconnect(); } }, { rootMargin: "600px" }).observe(v);
    poe();
  });
})();
