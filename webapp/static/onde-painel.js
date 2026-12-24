/* v6, painel em abas (23/12/2026): Perguntar · Resposta · Lotes · Sobre.
   Só mostra e esconde partes do painel; a lógica da busca continua em onde.js e a do mapa em onde-v6.js/onde-voo.js.
   Ganchos:
   - window.V6Abas.ir("resposta") troca de aba (também aceita "perguntar", "lotes", "sobre");
   - evento "v6:aba" no document, com detail.aba, quando a aba muda (o mapa pode reenquadrar se quiser);
   - onde.js chama scrollIntoView em #s1/#s2/#s5: aqui isso primeiro abre a aba da seção, sem mexer em onde.js. */
(function () {
  "use strict";
  var painel = document.getElementById("v6-painel"), abas = document.getElementById("v6-abas");
  if (!painel || !abas) return;
  var rolo = document.getElementById("v6-rolo"), lembrar = {};
  var atual = "perguntar";

  function ir(aba, manterRolagem) {
    if (!aba || aba === atual) return;
    lembrar[atual] = rolo.scrollTop;
    atual = aba;
    painel.dataset.aba = aba;
    abas.querySelectorAll("[data-aba]").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.aba === aba)); });
    rolo.classList.remove("v6-entra"); void rolo.offsetWidth; rolo.classList.add("v6-entra");
    if (!manterRolagem) rolo.scrollTop = lembrar[aba] || 0;
    // no celular, escolher uma aba com a gaveta fechada abre a gaveta
    document.body.classList.remove("v6-fechado", "v6-lote");
    document.dispatchEvent(new CustomEvent("v6:aba", { detail: { aba: aba } }));
  }
  painel.dataset.aba = atual;
  abas.addEventListener("click", function (e) { var b = e.target.closest("[data-aba]"); if (b) ir(b.dataset.aba); });
  abas.addEventListener("keydown", function (e) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    var l = Array.prototype.slice.call(abas.querySelectorAll("[data-aba]")), i = l.findIndex(function (b) { return b.dataset.aba === atual; });
    var n = l[(i + (e.key === "ArrowRight" ? 1 : l.length - 1)) % l.length]; ir(n.dataset.aba); n.focus();
  });

  // rolar até uma seção do painel = abrir a aba dela antes
  var orig = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (o) {
    var s = painel.contains(this) && this.closest("[data-aba]");
    if (s && s.dataset.aba !== atual) { ir(s.dataset.aba, true); rolo.scrollTop = 0; }
    if (s && (s.id === "s2" || s.id === "s1")) { rolo.scrollTo({ top: 0, behavior: "smooth" }); return; }
    return orig.apply(this, arguments);
  };
  // links internos (#s4 etc.)
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#s"]'); if (!a) return;
    var alvo = document.querySelector(a.getAttribute("href")); if (alvo && painel.contains(alvo)) { e.preventDefault(); alvo.scrollIntoView(); }
  });

  // a contagem da resposta aparece na aba "Resposta", sempre visível
  var tot = document.getElementById("r-total"), conta = document.getElementById("v6-conta");
  function copiar() { var t = (tot.textContent || "").trim(); conta.textContent = t || "—"; conta.classList.remove("v6-pisca"); void conta.offsetWidth; conta.classList.add("v6-pisca"); }
  if (tot && conta) { new MutationObserver(copiar).observe(tot, { childList: true, characterData: true, subtree: true }); copiar(); }

  window.V6Abas = { ir: ir, atual: function () { return atual; } };
})();
