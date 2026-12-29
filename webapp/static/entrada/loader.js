/* Versões da página de entrada da consulta, para o Arthur escolher (29/12). ?entrada=1..5 (0 = as caixas antigas).
   Cada versão é static/entrada/vN.js + vN.css; a escolhida fica na sessão. Provisório: sai quando uma for escolhida. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha");
  if (!ficha || !ficha.querySelector(".hub")) return;
  var eu = document.currentScript, base = eu.src.replace(/loader\.js.*$/, "");
  var q = new URLSearchParams(location.search).get("entrada"), n = "1";
  try { if (q !== null) sessionStorage.setItem("gab-entrada", q); n = sessionStorage.getItem("gab-entrada") || "1"; } catch (e) { n = q || "1"; }
  if (!/^[0-5]$/.test(n)) n = "1";
  var html = document.documentElement;
  if (n !== "0") {
    html.setAttribute("data-entrada", n);
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = base + "v" + n + ".css"; document.head.appendChild(l);
    var s = document.createElement("script"); s.src = base + "v" + n + ".js"; document.body.appendChild(s);
  }
  var nomes = ["antiga", "1", "2", "3", "4 rola", "5 rola"];
  var p = document.createElement("nav");
  p.setAttribute("aria-label", "Escolher a versão da entrada (só neste teste)");
  p.style.cssText = "position:fixed;right:8px;top:80px;z-index:9999;display:flex;flex-direction:column;gap:2px;font:600 11px monospace";
  nomes.forEach(function (nome, i) {
    var a = document.createElement("button");
    a.type = "button"; a.textContent = nome;
    a.style.cssText = "padding:4px 7px;border:1px solid #888;cursor:pointer;background:" + (String(i) === n ? "#B0402C;color:#fff" : "#fff;color:#222");
    a.addEventListener("click", function () { var u = new URL(location.href); u.searchParams.set("entrada", i); u.hash = ""; location.href = u.href; });
    p.appendChild(a);
  });
  function ver() { p.style.display = (ficha.getAttribute("data-aba") || "inicio") === "inicio" ? "flex" : "none"; }
  new MutationObserver(ver).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  document.body.appendChild(p); ver();
})();
