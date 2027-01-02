/* Estudos no celular: tocar numa opção leva o desenho à tela cheia (abas.js, gabNoMapa), como em Transporte; o botão de baixar
   só fica preso na tela para quem veio da aba Baixar. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), aba = ficha && ficha.querySelector(":scope > .aba-estudar");
  if (!aba) return;
  var barra = function () { return aba.querySelector(":scope > .ebx"); };
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-ir-estudos]");
    if (b && barra()) barra().classList.add("fixo");
  }, true);
  new MutationObserver(function () {
    if (ficha.getAttribute("data-aba") !== "estudar" && barra()) barra().classList.remove("fixo");
  }).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });

  var ALVOS = ".sol-datas button, [data-tocar], [data-horas], [data-lei-vol], .vt-seg[data-g='est'] button, [data-dir], .vt-fach, button[data-viab-outorga]";
  aba.addEventListener("click", function (e) {   // na captura: o vento refaz os botões ao clicar
    var b = e.isTrusted && e.target.closest(ALVOS);
    if (!b || b.disabled || !window.gabNoMapa) return;
    var titulo = b.matches(".sol-datas button") ? "Sol e sombra · " + b.textContent.trim()
      : b.matches("[data-tocar]") ? "Sol ao longo do dia"
      : b.matches("[data-horas]") ? "Horas de sol no chão"
      : b.matches("[data-lei-vol]") ? "Volume que a lei permite"
      : b.matches(".vt-seg button") ? "Vento · " + b.textContent.trim()
      : b.matches("[data-dir]") ? "Vento · " + ((b.querySelector("title") || {}).textContent || "direção escolhida").split(":")[0]
      : b.matches(".vt-fach") ? "Vento · fachada " + ((b.querySelector("b") || {}).textContent || "")
      : "Volume no lote";
    var parando = b.matches("[data-tocar]") && /Parar/.test(b.textContent);
    if (!parando) setTimeout(function () { window.gabNoMapa(titulo); }, 30);
  }, true);
})();
