/* Versões da página de entrada da consulta, para o Arthur escolher (29/12). ?entrada=9 (a de sempre agora: 2D, com a pergunta no carregamento), 2 (a que ele gostou), 6, 7 e 8 = variações 2A, 2B e 2C; 0 = as caixas antigas, 1, 3, 4 e 5 = as outras.
   Cada versão é static/entrada/vN.js + vN.css; a escolhida fica na sessão. Provisório: sai quando uma for escolhida. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha");
  if (!ficha || !ficha.querySelector(".hub")) return;
  var eu = document.currentScript, base = eu.src.replace(/loader\.js.*$/, "");
  // script.js troca o endereço pelo link do lote antes deste arquivo rodar: o ?entrada= é lido do endereço com que a página abriu
  var nav = (performance.getEntriesByType("navigation")[0] || {}).name || location.href;
  var q = new URL(location.href).searchParams.get("entrada"), n = "9";
  if (q === null) q = new URL(nav).searchParams.get("entrada");
  try { if (q !== null) sessionStorage.setItem("gab-entrada", q); n = sessionStorage.getItem("gab-entrada") || "9"; } catch (e) { n = q || "9"; }
  if (!/^[0-9]$/.test(n)) n = "9";
  var html = document.documentElement;
  if (n !== "0") {
    html.setAttribute("data-entrada", n);
    ["comum.css", "v" + n + ".css"].forEach(function (f) { var l = document.createElement("link"); l.rel = "stylesheet"; l.href = base + f; document.head.appendChild(l); });
    (n === "9" ? ["fatos.js", "v9.pergunta.js", "v9.js"] : ["fatos.js", "v" + n + ".js"]).forEach(function (f) { var s = document.createElement("script"); s.src = base + f; s.async = false; document.body.appendChild(s); });
  }
  /* "O mapa não carregou / Tentar de novo" (mapa.js) nasce dentro do mapa, e aqui a entrada fica por cima dele: o aviso
     sobe para o corpo da página enquanto a entrada está aberta, para o botão poder ser clicado */
  var bloco = document.getElementById("mapa-lote");
  function subirAviso() {
    var av = document.querySelector(".mapa-aviso");
    if (!bloco || !av || n === "0") return;
    var fora = (ficha.getAttribute("data-aba") || "inicio") === "inicio";
    if (fora === (av.parentNode === document.body)) return;
    if (fora) { av.setAttribute("data-top", av.style.top); document.body.appendChild(av); } else bloco.appendChild(av);
    av.style.position = fora ? "fixed" : "absolute";
    av.style.zIndex = fora ? "9998" : "6";
    var celular = window.innerWidth < 800;
    av.style.top = !fora ? av.getAttribute("data-top") : celular ? "auto" : "calc(var(--nav-h, 74px) + " + (/[26789]/.test(n) ? 128 : 12) + "px)";
    av.style.bottom = fora && celular ? "40px" : "";
  }
  if (bloco) new MutationObserver(subirAviso).observe(bloco, { childList: true });
  new MutationObserver(subirAviso).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  subirAviso();

  var nomes = ["antiga", "1", "2", "3", "4", "5", "2A", "2B", "2C", "2D"], ordem = [9, 2, 6, 7, 8, 0, 1, 3, 4, 5];   // barra no pé: não cobre conteúdo
  var p = document.createElement("nav");
  p.setAttribute("aria-label", "Escolher a versão da entrada (só neste teste)");
  p.style.cssText = "position:fixed;left:0;right:0;top:auto;bottom:0;margin:0;border-bottom:0;height:30px;box-sizing:border-box;z-index:9999;display:flex;justify-content:center;align-items:center;gap:4px;background:var(--papel,#fff);border-top:1px solid #888;font:600 11px monospace";
  ordem.forEach(function (i) {
    var nome = nomes[i];
    var a = document.createElement("button");
    a.type = "button"; a.textContent = nome;
    a.style.cssText = "padding:4px 7px;border:1px solid #888;cursor:pointer;background:" + (String(i) === n ? "#B0402C;color:#fff" : "#fff;color:#222");
    a.addEventListener("click", function () { try { sessionStorage.setItem("gab-entrada", String(i)); } catch (e) {}
      var u = new URL(location.href); u.searchParams.delete("entrada"); u.hash = ""; history.replaceState(history.state, "", u.href); location.reload(); });
    p.appendChild(a);
  });
  function ver() { p.style.display = (ficha.getAttribute("data-aba") || "inicio") === "inicio" ? "flex" : "none"; }
  new MutationObserver(ver).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  document.body.appendChild(p); ver();
})();
