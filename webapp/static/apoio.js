/* Apoio compacto (26/12): nome e recado, depois uma escolha entre dois botões. O recado é gravado com a marca da escolha.
   O site não confere o pagamento: a marca diz só qual botão a pessoa apertou. */
(function () {
  "use strict";
  document.querySelectorAll(".recado").forEach(function (caixa) {
    var area = caixa.closest(".doacao-popup, .doacao-cartao, .apoiar-pagina"), velho = caixa.querySelector(".recado-enviar");
    if (!area || !velho) return;
    area.classList.add("apoio2");
    var nome = caixa.querySelector(".recado-nome"), msg = caixa.querySelector(".recado-msg"), st = caixa.querySelector(".recado-status");
    var dois = document.createElement("div"); dois.className = "apoio-dois";
    dois.innerHTML = '<button type="button" data-e="recado">Enviar só o recado</button><button type="button" data-e="pix">Enviar Pix simbólico</button>';
    velho.replaceWith(dois);
    var ocupado = false;
    dois.addEventListener("click", function (ev) {
      var b = ev.target.closest("button"); if (!b || ocupado) return;
      var pix = b.getAttribute("data-e") === "pix", n = nome.value.trim(), m = msg.value.trim();
      if (pix) area.classList.add("apoio-pix");
      if (!pix && !n && !m) { st.textContent = "Escreva seu nome ou um recado."; return; }
      ocupado = true; st.textContent = "Enviando…";
      var marca = pix ? "[escolheu Pix] " : "[só recado] ";
      fetch("/recado", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: n, mensagem: (marca + m).slice(0, 500) }), keepalive: true })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d.ok) throw new Error(d.erro || "");
          nome.value = ""; msg.value = "";   // o mesmo recado não vai duas vezes
          st.textContent = pix ? "Recado guardado. O Pix é só escanear ou copiar." : "Recado enviado. Obrigado!";
        })
        .catch(function () { st.textContent = "Não consegui enviar o recado. Ele continua escrito aqui: tente de novo."; })
        .finally(function () { ocupado = false; });
    });
  });
})();
