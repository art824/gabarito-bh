/* Apoio em duas vistas: primeiro só o bilhete e dois botões; o clique troca o miolo para o Pix (com ou sem recado).
   O site não confere o pagamento: a marca no recado diz só qual botão a pessoa apertou. */
(function () {
  "use strict";
  var marcouPix = false;

  function enviar(caixa, marca, ok) {
    var nome = caixa.querySelector(".recado-nome"), msg = caixa.querySelector(".recado-msg"), st = caixa.querySelector(".recado-status");
    var n = nome.value.trim(), m = msg.value.trim();
    nome.value = ""; msg.value = "";   // o mesmo recado não vai duas vezes (script.js também olha estes campos ao copiar o Pix)
    st.textContent = "Enviando…";
    fetch("/recado", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: n, mensagem: (marca + m).slice(0, 500) }), keepalive: true })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (!d.ok) throw new Error(d.erro || ""); st.textContent = ok; })
      .catch(function () { nome.value = n; msg.value = m; st.textContent = "Não consegui enviar o recado. Ele continua escrito aqui: tente de novo."; });
  }
  function preenchida(caixa) { return !!(caixa.querySelector(".recado-nome").value.trim() || caixa.querySelector(".recado-msg").value.trim()); }

  /* página /apoiar: os campos ficam à vista */
  document.querySelectorAll(".apoiar-pagina .recado").forEach(function (caixa) {
    var velho = caixa.querySelector(".recado-enviar"), area = caixa.closest(".apoiar-pagina");
    if (!velho) return;
    var dois = document.createElement("div"); dois.className = "apoio-dois";
    dois.innerHTML = '<button type="button" data-e="recado">Enviar só o recado</button><button type="button" data-e="pix">Apoiar</button>';
    velho.replaceWith(dois);
    dois.addEventListener("click", function (ev) {
      var b = ev.target.closest("button"); if (!b) return;
      var pix = b.getAttribute("data-e") === "pix";
      if (pix) area.classList.add("apoio-pix");
      if (!pix && !preenchida(caixa)) { caixa.querySelector(".recado-status").textContent = "Escreva seu nome ou um recado."; return; }
      enviar(caixa, pix ? "[escolheu Pix] " : "[só recado] ", pix ? "Recado guardado. O Pix é só escanear ou copiar." : "Recado enviado. Obrigado!");
    });
  });

  document.querySelectorAll(".ap-troca").forEach(function (troca) {
    var area = troca.closest(".doacao-popup, .doacao-cartao") || troca;
    var v1 = troca.querySelector(".ap-v1"), v2 = troca.querySelector(".ap-v2"), caixa = v2.querySelector(".recado");
    var verQr = v2.querySelector(".ap-ver-qr"), ocupado = false;
    area.classList.add("apoio2");

    /* a vista antiga some em fade, a altura anda até a da nova e a nova aparece */
    function trocar(sai, entra) {
      if (ocupado) return; ocupado = true;
      var h0 = troca.offsetHeight;
      troca.style.height = h0 + "px"; sai.classList.add("ap-some");
      setTimeout(function () {
        sai.hidden = true; sai.classList.remove("ap-some");
        entra.classList.add("ap-some"); entra.hidden = false;
        troca.style.height = "auto"; var h1 = troca.offsetHeight;
        troca.style.height = h0 + "px"; void troca.offsetHeight;
        troca.style.height = h1 + "px";
        requestAnimationFrame(function () { entra.classList.remove("ap-some"); });
        setTimeout(function () {
          troca.style.height = ""; ocupado = false;
          if (!area.classList.contains("doacao-popup") && area.getBoundingClientRect().top < 0) area.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 380);
      }, 200);
    }

    v1.addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-ap]"); if (!b || ocupado) return;
      var recado = b.getAttribute("data-ap") === "recado";
      troca.classList.toggle("ap-com-recado", recado);
      if (!recado && !marcouPix) {   // como antes: a escolha do Pix fica registrada
        marcouPix = true;
        fetch("/recado", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nome: "", mensagem: "[escolheu Pix] " }), keepalive: true }).catch(function () { marcouPix = false; });
      }
      trocar(v1, v2);
    });
    v2.querySelector(".ap-volta").addEventListener("click", function () { trocar(v2, v1); });
    verQr.addEventListener("click", function () {
      var abre = !troca.classList.contains("ap-qr");
      troca.classList.toggle("ap-qr", abre);
      verQr.setAttribute("aria-expanded", abre); verQr.textContent = abre ? "Esconder QR code" : "Mostrar QR code";
    });

    var velho = caixa.querySelector(".recado-enviar"), so = velho.cloneNode(true);   // o clone não leva o clique do script.js
    velho.replaceWith(so);
    so.addEventListener("click", function () {
      if (!preenchida(caixa)) { caixa.querySelector(".recado-status").textContent = "Escreva seu nome ou um recado."; return; }
      enviar(caixa, "[só recado] ", "Recado enviado. Obrigado!");
    });
    /* copiar o Pix com o campo preenchido leva o recado junto; corre antes do script.js (captura) */
    v2.addEventListener("click", function (ev) {
      if (ev.target.closest(".doacao-copiar") && troca.classList.contains("ap-com-recado") && preenchida(caixa)) enviar(caixa, "[escolheu Pix] ", "Recado enviado. Obrigado!");
    }, true);
  });
})();
