/* Modo arquiteto (24/12/2026): em vez da frase, filtros técnicos. Não verificado fica fora e é contado. */
(function () {
  "use strict";

  var FAIXAS = [
    ["Terreno e potencial", [["area", "Área do terreno", "m²"], ["larg", "Largura média", "m"], ["ca_max", "CA máximo", "×"], ["ca_bas", "CA básico", "×"], ["pot", "Potencial no CA máximo", "m²"]]],
    ["O que já existe", [["construida", "Área construída no cadastro", "m²"], ["alt15", "Altura em 2015", "m"], ["ano", "Ano da construção", ""], ["unid", "Unidades", ""]]]
  ];
  // posição em meta.bits.restr
  var RESTR = [[3, "Bem tombado"], [11, "Entorno IEPHA"], [12, "Entorno IPHAN"], [2, "Inundação"], [1, "Escorregamento"], [0, "APP"], [13, "Conexão verde"], [4, "Fundo de vale"], [9, "Projeto viário prioritário"], [10, "Operação urbana"]];
  var NOMES = {}; FAIXAS.forEach(function (g) { g[1].forEach(function (f) { NOMES[f[0]] = f; }); });
  var num = function (x) { return x.toLocaleString("pt-BR", { useGrouping: x >= 10000 }); };

  // os filtros em palavras (topo da ficha e legenda do mapa)
  window.ArqTxt = function (a) {
    var p = [];
    Object.keys(a.f || {}).forEach(function (k) {
      var n = NOMES[k], v = a.f[k]; if (!n || !v) return;
      var u = n[2] ? " " + n[2] : "";
      p.push(n[1].toLowerCase().replace("ca ", "CA ") + " " + (v[0] != null && v[1] != null ? num(v[0]) + " a " + num(v[1]) : v[0] != null ? "≥ " + num(v[0]) : "≤ " + num(v[1])) + u);
    });
    if (a.z && a.z.length) p.push("zona " + a.z.join(" ou "));
    if (a.ad && a.ad.length) p.push(a.ad.join(" ou "));
    Object.keys(a.r || {}).forEach(function (b) { var r = RESTR.filter(function (x) { return x[0] === +b; })[0]; if (r) p.push((a.r[b] === 1 ? "com " : "sem ") + r[1]); });
    return p.length ? "lotes com: " + p.join(" · ") : "todos os lotes";
  };

  // "1.500,5", "1.500" e "2.5" querem dizer o que parecem
  function ler(t) {
    t = (t || "").trim().replace(/\s/g, ""); if (!t) return null;
    if (t.indexOf(",") >= 0) t = t.replace(/\./g, "").replace(",", "."); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
    var x = Number(t); return isFinite(x) && x >= 0 ? x : NaN;
  }

  function montar() {
    var cx = document.querySelector(".fr"), painel = document.getElementById("v6-painel"), abas = document.getElementById("v6-abas");
    if (!cx || !window.ONDE || !ONDE.meta) return setTimeout(montar, 120);
    var meta = ONDE.meta, esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    var chave = document.createElement("div");
    chave.className = "arq-chave";
    chave.innerHTML = '<button type="button" class="arq-sw" role="switch" aria-checked="false" title="Filtros técnicos no lugar da pergunta"><i aria-hidden="true"></i>Modo arquiteto</button>' +
      '<button type="button" class="fr-info" aria-pressed="false" aria-label="Sobre esta busca: fontes e limites" title="Sobre: fontes e limites">i</button>';
    painel.insertBefore(chave, abas);
    abas.querySelector('[data-aba="sobre"]').hidden = true;
    var antesSobre = "perguntar";

    var chip = function (tipo, v, t) { return '<button type="button" class="arq-chip" data-' + tipo + '="' + esc(v) + '" aria-pressed="false">' + esc(t) + "</button>"; };
    var faixa = function (f) {
      var campo = function (i, ph) { return '<input type="text" inputmode="decimal" autocomplete="off" data-f="' + f[0] + '" data-i="' + i + '" placeholder="' + ph + '" aria-label="' + esc(f[1] + " " + ph) + '">'; };
      return '<div class="arq-faixa"><span>' + esc(f[1]) + (f[2] ? " <small>" + f[2] + "</small>" : "") + "</span>" + campo(0, "mín") + campo(1, "máx") + "</div>";
    };
    var grupo = function (t, corpo, aberto) { return "<details" + (aberto ? " open" : "") + "><summary>" + t + '<b class="arq-n"></b></summary><div class="arq-corpo">' + corpo + "</div></details>"; };
    var f = document.createElement("form");
    f.className = "arq"; f.onsubmit = function () { return false; };
    f.innerHTML =
      grupo(FAIXAS[0][0], FAIXAS[0][1].map(faixa).join(""), true) +
      grupo("Zoneamento", '<div class="arq-chips">' + meta.dicts.zonas.map(function (z) { return chip("z", z, z); }).join("") + "</div>") +
      grupo("ADE <small>qualquer uma das marcadas</small>", '<div class="arq-chips">' + meta.bits.ades.map(function (n) { return chip("ad", n, n.replace(/^ADE (d[aoe]s? )?/, "")); }).join("") + "</div>") +
      grupo("Restrições <small>1 clique: com · 2: sem</small>", '<div class="arq-chips">' + RESTR.map(function (r) { return chip("r", r[0], r[1]); }).join("") + "</div>") +
      grupo(FAIXAS[1][0], FAIXAS[1][1].map(faixa).join("")) +
      '<button type="button" class="link-btn arq-limpar">Limpar filtros</button>';
    cx.insertBefore(f, cx.querySelector(".fr-onde"));

    var A = ONDE.arqAtual() || { f: {}, z: [], ad: [], r: {} }, t = 0;
    A.f = A.f || {}; A.z = A.z || []; A.ad = A.ad || []; A.r = A.r || {};
    var ligado = !!ONDE.arqAtual();
    function copia() { return JSON.parse(JSON.stringify(A)); }
    function pintar() {
      cx.classList.toggle("modo-arq", ligado);
      chave.querySelector(".arq-sw").setAttribute("aria-checked", ligado);
      f.querySelectorAll("[data-z]").forEach(function (b) { b.setAttribute("aria-pressed", A.z.indexOf(b.dataset.z) >= 0); });
      f.querySelectorAll("[data-ad]").forEach(function (b) { b.setAttribute("aria-pressed", A.ad.indexOf(b.dataset.ad) >= 0); });
      f.querySelectorAll("[data-r]").forEach(function (b) {
        var v = A.r[b.dataset.r], nome = b.textContent.replace(/^(com|sem) · /, "");
        b.setAttribute("aria-pressed", v != null); b.classList.toggle("sem", v === 0); b.textContent = (v === 1 ? "com · " : v === 0 ? "sem · " : "") + nome;
      });
      f.querySelectorAll("details").forEach(function (d) {
        var n = d.querySelectorAll('[aria-pressed="true"]').length + Array.prototype.filter.call(d.querySelectorAll("input"), function (i) { return i.value.trim(); }).length;
        d.querySelector(".arq-n").textContent = n || "";
      });
    }
    f.querySelectorAll("input").forEach(function (i) { var v = (A.f[i.dataset.f] || [])[+i.dataset.i]; if (v != null) i.value = num(v); });
    function aplicar() { pintar(); if (ligado) ONDE.arquiteto(copia()); }
    f.addEventListener("input", function (e) {
      var i = e.target; if (!i.dataset.f) return;
      clearTimeout(t); t = setTimeout(function () {
        var par = Array.prototype.map.call(i.parentNode.querySelectorAll("input"), function (x) { var v = ler(x.value); x.setAttribute("aria-invalid", v !== v); return v !== v ? null : v; });
        if (par[0] == null && par[1] == null) delete A.f[i.dataset.f]; else A.f[i.dataset.f] = par;
        aplicar();
      }, 450);
    });
    f.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      var d = b.dataset, l = d.z != null ? A.z : d.ad != null ? A.ad : null;
      if (l) { var v = d.z != null ? d.z : d.ad, k = l.indexOf(v); if (k >= 0) l.splice(k, 1); else l.push(v); }
      else if (d.r != null) { if (A.r[d.r] == null) A.r[d.r] = 1; else if (A.r[d.r] === 1) A.r[d.r] = 0; else delete A.r[d.r]; }
      else if (b.classList.contains("arq-limpar")) { A = { f: {}, z: [], ad: [], r: {} }; f.querySelectorAll("input").forEach(function (x) { x.value = ""; x.removeAttribute("aria-invalid"); }); }
      else return;
      aplicar();
    });
    chave.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b || !window.V6Abas) return;
      if (b.classList.contains("fr-info")) {
        var sobre = painel.dataset.aba === "sobre";
        if (!sobre) antesSobre = painel.dataset.aba || "perguntar";
        b.setAttribute("aria-pressed", !sobre); return V6Abas.ir(sobre ? antesSobre : "sobre");
      }
      chave.querySelector(".fr-info").setAttribute("aria-pressed", "false");
      ligado = !ligado; pintar(); ONDE.arquiteto(ligado ? copia() : null);
      if (window.V6Abas) V6Abas.ir("perguntar");
    });
    pintar();
  }
  montar();
})();
