/* Entrada 9: a pergunta opcional "quem está olhando?". Uma faixa discreta no pé da tela (já na cobertura da chegada, que o
   chegada.js abre na página anterior). Responder nunca bloqueia nada.
   A resposta vale para a sessão ("gab-modo": "arq", "terreno" ou "tudo") e é avisada pelo evento "gab:modo". */
(function () {
  "use strict";
  if (window.GabPergunta) return;
  var eu = document.currentScript;
  if (eu && !document.querySelector('link[href*="entrada/v9.css"]')) {
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = eu.src.replace(/v9\.pergunta\.js/, "v9.css"); l.onload = function () { por(true); }; document.head.appendChild(l);
  }
  function ler(k) { try { return sessionStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function gravar(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }

  var el = null;
  var OPCOES = [
    { k: "arq", c: "Arquiteto(a)" },
    { k: "terreno", c: "Entender o terreno" },
    { k: "tudo", c: "Neutro" }
  ];
  function modo() { var m = ler("gab-modo"); return m === "arq" || m === "terreno" || m === "tudo" ? m : ""; }

  function montar() {
    el = document.createElement("section");
    el.className = "e9-q parada"; el.setAttribute("aria-label", "Ajustar a página para quem olha");
    el.innerHTML = '<div class="e9-qd"><p class="e9-qr" aria-live="polite"></p><div role="group" aria-label="Quem está olhando">' +
      OPCOES.map(function (o) { return '<button type="button" data-modo="' + o.k + '">' + o.c + "</button>"; }).join("") + "</div></div>";
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-modo]");
      if (b) escolher(b.dataset.modo);
    });
    document.body.appendChild(el);
    marcar();
    var f = document.querySelector(".ficha");
    if (f) { new MutationObserver(ver).observe(f, { attributes: true, attributeFilter: ["data-aba"] }); ver(); }
  }
  /* só existe na tela de início: com uma aba aberta (inclusive por link direto) sai de cima dos botões */
  function ver() {
    if (!el) return;
    var f = document.querySelector(".ficha"), fora = !!f && (f.getAttribute("data-aba") || "inicio") !== "inicio";
    el.classList.toggle("fora", fora); el.inert = fora;
  }
  function marcar() {
    if (!el) return;
    var m = modo();
    [].forEach.call(el.querySelectorAll("[data-modo]"), function (b) { b.setAttribute("aria-pressed", b.dataset.modo === m); });
    var curto = document.documentElement.clientWidth < 760 && !el.classList.contains("alto");   // no celular, depois do carregamento, cabe numa linha só
    el.querySelector(".e9-qr").textContent = curto ? "Olhar:" : m ? "Destacando para você:" : "Quem está olhando?";
  }
  function escolher(k) {
    gravar("gab-modo", k); marcar();
    document.dispatchEvent(new CustomEvent("gab:modo", { detail: modo() }));
    por();
  }
  /* o lugar, em pixels: o CSS faz a viagem */
  function por(parada) {
    if (!el) return;
    var W = document.documentElement.clientWidth, A = window.innerHeight, w, h, x, y;
    var face = el.querySelector(".e9-qd");
    face.style.width = W < 760 ? W - 20 + "px" : "max-content"; w = face.offsetWidth + 2;
    h = face.offsetHeight + 2; x = (W - w) / 2;
    /* durante a descida da chegada o aviso e o crédito ficam no pé: a faixa para acima deles */
    y = A - h - (document.documentElement.classList.contains("chegando") || document.querySelector(".chegada-home.aberta") ? 92 : W < 760 ? 47 : 40);
    if (parada) el.classList.add("parada");
    el.style.width = w + "px"; el.style.height = h + "px";
    el.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px)";
    if (parada) { void el.offsetWidth; el.classList.remove("parada"); }
  }
  function mostrar(alto) {
    var novo = !el;
    if (novo) montar();
    el.hidden = false; el.classList.toggle("alto", !!alto); marcar();
    por(novo);
  }
  function esconder() { if (el) el.hidden = true; }

  window.addEventListener("resize", function () { por(true); });
  window.addEventListener("pageshow", function (e) { if (e.persisted && el && document.querySelector(".busca-hero")) { el.remove(); el = null; } });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { por(true); });

  window.GabPergunta = { mostrar: mostrar, esconder: esconder, modo: modo };
  if (eu && eu.dataset.abrir) mostrar(true);
})();
