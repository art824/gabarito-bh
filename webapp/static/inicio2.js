/* Página inicial (26/12): as animações em vídeo dos banners. */
(function () {
  "use strict";
  /* os laços são vídeos prontos (nada é desenhado na hora, então não engasgam); só baixam e tocam quando aparecem */
  var olho = new IntersectionObserver(function (lista) {
    lista.forEach(function (e) {
      var v = e.target;
      if (!e.isIntersecting) return v.pause();
      if (!v.src) v.src = v.getAttribute("data-src");
      v.play().catch(function () {});
    });
  }, { rootMargin: "200px" });
  document.querySelectorAll("video.laco").forEach(function (v) { v.muted = true; olho.observe(v); });
})();
