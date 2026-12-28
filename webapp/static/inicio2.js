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
  /* a imagem de capa (poster) também só baixa perto da tela: antes eram 183 KB na abertura, abaixo da dobra.
     Margem bem maior que a do vídeo, para a capa já estar lá quando a caixa aparecer */
  var capa = new IntersectionObserver(function (lista) {
    lista.forEach(function (e) {
      if (!e.isIntersecting) return;
      var v = e.target, p = v.getAttribute("data-poster");
      if (p && !v.poster) v.poster = p;
      capa.unobserve(v);
    });
  }, { rootMargin: "1200px 0px" });
  document.querySelectorAll("video.laco").forEach(function (v) { v.muted = true; capa.observe(v); olho.observe(v); });
})();
