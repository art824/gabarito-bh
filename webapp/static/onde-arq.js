/* Modo arquiteto: em vez da frase, filtros técnicos. Não verificado fica fora e é contado.
   A conta muda enquanto a pessoa digita; cada filtro ligado aparece no alto e sai com um clique; tudo vai no link. */
(function () {
  "use strict";

  var FAIXAS = [
    ["Terreno e potencial", [["area", "Área do terreno", "m²"], ["larg", "Largura média", "m"], ["ca_max", "CA máximo", "×"], ["ca_bas", "CA básico", "×"], ["pot", "Potencial no CA máximo", "m²"]]],
    ["O que já existe", [["construida", "Área construída no cadastro", "m²"], ["alt15", "Altura em 2015", "m"], ["ano", "Ano da construção", ""], ["unid", "Unidades", ""]]]
  ];
  // posição em meta.bits.restr; a 14 (Município) só existe quando o arquivo dela carregou
  var RESTR = [[3, "Bem tombado"], [14, "Proteção municipal"], [11, "Entorno IEPHA"], [12, "Entorno IPHAN"], [2, "Risco de inundação"], [1, "Risco de escorregamento"], [0, "APP"], [13, "Conexão verde"], [4, "Fundo de vale"], [9, "Projeto viário prioritário"], [10, "Operação urbana"]];
  var FAMILIAS = [["Ocupação preferencial", /^OP-/], ["Ocupação moderada", /^OM-/], ["Preservação ambiental", /^PA-/], ["Centralidade e grandes equipamentos", /^(CR|AGE)/], ["Interesse social", /^(ZEIS|AEIS)/]];
  var NOMES = {}; FAIXAS.forEach(function (g) { g[1].forEach(function (f) { NOMES[f[0]] = f; }); });
  var num = function (x) { return x.toLocaleString("pt-BR", { maximumFractionDigits: 2 }); };
  var val = function (k, x) { return k === "ano" ? String(x) : num(x); };   // ano não leva ponto
  var baixo = function (t) { return /^[A-Z][a-z]/.test(t) && !/^(Entorno IE|Entorno IP)/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t.replace(/^Entorno/, "entorno"); };
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var semAde = function (n) { return n.replace(/^ADE (d[aoe]s? )?/, ""); };

  // cada filtro ligado: [texto, como tirar]
  function ligados(a) {
    var p = [];
    Object.keys(a.f || {}).forEach(function (k) {
      var n = NOMES[k], v = a.f[k]; if (!n || !v) return;
      var u = n[2] ? " " + n[2] : "";
      p.push([n[1] + " " + (v[0] != null && v[1] != null ? val(k, v[0]) + " a " + val(k, v[1]) : v[0] != null ? "≥ " + val(k, v[0]) : "≤ " + val(k, v[1])) + u, "f", k]);
    });
    (a.z || []).forEach(function (z) { p.push(["zona " + z, "z", z]); });
    (a.ad || []).forEach(function (z) { p.push(["ADE " + semAde(z), "ad", z]); });
    Object.keys(a.r || {}).forEach(function (b) { var r = RESTR.filter(function (x) { return x[0] === +b; })[0]; if (r) p.push([(a.r[b] === 1 ? "com " : "sem ") + baixo(r[1]), "r", b]); });
    return p;
  }
  // os filtros em palavras (topo da ficha e legenda do mapa)
  window.ArqTxt = function (a) {
    var p = ligados({ f: a.f, r: a.r }).map(function (x) { return x[0]; });
    if (a.z && a.z.length) p.splice(Object.keys(a.f || {}).length, 0, "zona " + a.z.join(" ou "));
    if (a.ad && a.ad.length) p.push(a.ad.join(" ou "));
    return p.length ? "lotes com: " + p.join(" · ") : "todos os lotes";
  };

  // "1.500,5", "1.500" e "2.5" querem dizer o que parecem
  function ler(t) {
    t = (t || "").trim().replace(/\s/g, ""); if (!t) return null;
    if (t.indexOf(",") >= 0) t = t.replace(/\./g, "").replace(",", "."); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
    var x = Number(t); return isFinite(x) && x >= 0 ? x : NaN;
  }
  function limpo(a) {   // o que vem do link: só entra o que a página conhece
    a = a || {}; var o = { f: {}, z: [], ad: [], r: {} };
    Object.keys(a.f || {}).forEach(function (k) {
      var v = a.f[k]; if (!NOMES[k] || !Array.isArray(v)) return;
      var par = [0, 1].map(function (i) { return typeof v[i] === "number" && v[i] >= 0 ? v[i] : null; });
      if (par[0] != null || par[1] != null) o.f[k] = par;
    });
    o.z = (Array.isArray(a.z) ? a.z : []).filter(function (z) { return ONDE.meta.dicts.zonas.indexOf(z) >= 0; });
    o.ad = (Array.isArray(a.ad) ? a.ad : []).filter(function (z) { return ONDE.meta.bits.ades.indexOf(z) >= 0; });
    Object.keys(a.r || {}).forEach(function (b) { if (RESTR.some(function (x) { return x[0] === +b; }) && (a.r[b] === 0 || a.r[b] === 1)) o.r[b] = a.r[b]; });
    return o;
  }

  function montar() {
    var cx = document.querySelector(".fr"), casa = document.getElementById("px-arq");
    if (!cx || !casa || !window.ONDE || !ONDE.meta) return setTimeout(montar, 120);
    var meta = ONDE.meta;
    if (!meta.municipal) RESTR = RESTR.filter(function (r) { return r[0] !== 14; });
    var chave = document.createElement("div");
    chave.className = "arq-chave";
    chave.innerHTML = '<button type="button" class="arq-sw" role="switch" aria-checked="false" title="Filtros técnicos no lugar da pergunta"><i aria-hidden="true"></i>Modo arquiteto</button>';
    casa.appendChild(chave);
    var chip = function (tipo, v, t) { return '<button type="button" class="arq-chip" data-' + tipo + '="' + esc(v) + '" aria-pressed="false">' + esc(t) + "</button>"; };
    var faixa = function (f) {
      var campo = function (i, ph) { return '<input type="text" inputmode="decimal" autocomplete="off" data-f="' + f[0] + '" data-i="' + i + '" placeholder="' + ph + '" aria-label="' + esc(f[1] + ", " + (i ? "máximo" : "mínimo") + (f[2] ? " em " + f[2] : "")) + '">'; };
      return '<div class="arq-faixa"><span>' + esc(f[1]) + (f[2] ? " <small>" + f[2] + "</small>" : "") + '<small class="arq-dica" data-dica="' + f[0] + '"></small></span>' + campo(0, "mín") + campo(1, "máx") + "</div>";
    };
    var grupo = function (t, corpo, aberto) { return "<details" + (aberto ? " open" : "") + "><summary>" + t + '<b class="arq-n"></b></summary><div class="arq-corpo">' + corpo + "</div></details>"; };
    var f = document.createElement("form");
    f.className = "arq"; f.onsubmit = function () { return false; };
    f.innerHTML =
      '<div class="arq-ligados" aria-label="Filtros ligados" hidden></div>' +
      grupo(FAIXAS[0][0], FAIXAS[0][1].map(faixa).join(""), true) +
      grupo("Zoneamento", FAMILIAS.map(function (g) { return '<p class="arq-fam">' + g[0] + '</p><div class="arq-chips">' + meta.dicts.zonas.filter(function (z) { return g[1].test(z); }).map(function (z) { return chip("z", z, z); }).join("") + "</div>"; }).join("")) +
      grupo("Restrições", RESTR.map(function (r) {
        var bt = function (v, t) { return '<button type="button" class="arq-chip" data-r="' + r[0] + '" data-v="' + v + '" aria-pressed="false" aria-label="' + t + " " + esc(r[1]) + '">' + t + "</button>"; };
        return '<div class="arq-tri"><span>' + esc(r[1]) + "</span>" + bt(1, "com") + bt(0, "sem") + "</div>";
      }).join("")) +
      grupo("ADE", '<div class="arq-chips">' + meta.bits.ades.map(function (n) { return chip("ad", n, semAde(n)); }).join("") + "</div>") +
      grupo(FAIXAS[1][0], FAIXAS[1][1].map(faixa).join(""));
    var dir = cx.querySelector(".px-dir"); dir.parentNode.insertBefore(f, dir);
    // duas ordens a mais nos exemplos, só neste modo
    var ordem = document.querySelector("#px-ex .ordem");
    if (ordem) ordem.insertAdjacentHTML("beforeend", '<button type="button" class="so-arq" data-ord="m2">Mais m² no total</button><button type="button" class="so-arq" data-ord="menor">Menor terreno</button>');

    var A = limpo(ONDE.arqAtual()), t = 0, ligado = !!ONDE.arqAtual(), topo = f.querySelector(".arq-ligados");
    function copia() { return JSON.parse(JSON.stringify(A)); }
    function pintar() {
      cx.classList.toggle("modo-arq", ligado);
      chave.querySelector(".arq-sw").setAttribute("aria-checked", ligado);
      f.querySelectorAll("[data-z]").forEach(function (b) { b.setAttribute("aria-pressed", A.z.indexOf(b.dataset.z) >= 0); });
      f.querySelectorAll("[data-ad]").forEach(function (b) { b.setAttribute("aria-pressed", A.ad.indexOf(b.dataset.ad) >= 0); });
      f.querySelectorAll("[data-r]").forEach(function (b) { b.setAttribute("aria-pressed", A.r[b.dataset.r] === +b.dataset.v); });
      f.querySelectorAll("details").forEach(function (d) {
        var n = d.querySelectorAll('[aria-pressed="true"]').length; d.querySelectorAll(".arq-faixa").forEach(function (x) { if (A.f[x.querySelector("input").dataset.f]) n++; });
        d.querySelector(".arq-n").textContent = n || "";
      });
      var l = ligados(A); topo.hidden = !l.length;
      topo.innerHTML = l.map(function (x) { return '<button type="button" class="arq-tira" data-tipo="' + x[1] + '" data-k="' + esc(x[2]) + '" aria-label="Tirar o filtro ' + esc(x[0]) + '">' + esc(x[0]) + ' <i aria-hidden="true">×</i></button>'; }).join("") + (l.length > 1 ? '<button type="button" class="link-btn arq-limpar">Limpar tudo</button>' : "");
    }
    function campos() {
      f.querySelectorAll("input").forEach(function (i) { var v = (A.f[i.dataset.f] || [])[+i.dataset.i]; i.value = v != null ? val(i.dataset.f, v) : ""; i.removeAttribute("aria-invalid"); });
      f.querySelectorAll(".arq-dica").forEach(dica);
    }
    var ESC = null;
    function dica(d) {   // onde ficam 90% dos lotes, para a pessoa saber que número faz sentido
      var e = ESC && ESC[d.dataset.dica], n = NOMES[d.dataset.dica], r = function (x) { return n[2] === "×" ? num(x) : val(d.dataset.dica, Math.round(x)); };
      d.classList.remove("arq-erro"); d.textContent = !e ? "" : e[0] === e[1] ? "quase sempre " + r(e[0]) : "maioria: " + r(e[0]) + " a " + r(e[1]);
    }
    if (ONDE.escalas) ONDE.escalas(Object.keys(NOMES)).then(function (e) { ESC = e; f.querySelectorAll(".arq-dica").forEach(dica); lerCampos(); });
    function aplicar() { pintar(); if (ligado) ONDE.arquiteto(copia()); }
    function lerCampos() {   // marca o que está escrito errado; devolve o que vale
      var F = {};
      f.querySelectorAll(".arq-faixa").forEach(function (x) {
        var is = x.querySelectorAll("input"), par = [ler(is[0].value), ler(is[1].value)], d = x.querySelector(".arq-dica");
        var ruim = [par[0] !== par[0], par[1] !== par[1]], troca = !ruim[0] && !ruim[1] && par[0] != null && par[1] != null && par[0] > par[1];
        is[0].setAttribute("aria-invalid", ruim[0] || troca); is[1].setAttribute("aria-invalid", ruim[1] || troca);
        if (ruim[0] || ruim[1] || troca) { d.classList.add("arq-erro"); d.textContent = troca ? "o mínimo passou do máximo" : "escreva só números"; }
        else if (d.classList.contains("arq-erro")) dica(d);
        if (troca) return;   // par trocado não filtra: o aviso diz por quê
        par = par.map(function (v) { return v !== v ? null : v; });
        if (par[0] != null || par[1] != null) F[is[0].dataset.f] = par;
      });
      return F;
    }
    f.addEventListener("input", function (e) {
      if (!e.target.dataset.f) return;
      clearTimeout(t); t = setTimeout(function () { var antes = JSON.stringify(A.f); A.f = lerCampos(); if (JSON.stringify(A.f) !== antes) aplicar(); }, 220);
    });
    f.addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      var d = b.dataset, tira = function (l, v) { var k = l.indexOf(v); if (k >= 0) l.splice(k, 1); else l.push(v); };
      clearTimeout(t); A.f = lerCampos();
      if (b.classList.contains("arq-tira")) { if (d.tipo === "f" || d.tipo === "r") delete A[d.tipo][d.k]; else tira(A[d.tipo], d.k); campos(); }
      else if (b.classList.contains("arq-limpar")) { A = limpo(null); campos(); }
      else if (d.z != null) tira(A.z, d.z);
      else if (d.ad != null) tira(A.ad, d.ad);
      else if (d.r != null) { if (A.r[d.r] === +d.v) delete A.r[d.r]; else A.r[d.r] = +d.v; }
      else return;
      aplicar();
    });
    chave.addEventListener("click", function (e) {
      if (!e.target.closest("button")) return;
      ligado = !ligado; pintar(); ONDE.arquiteto(ligado ? copia() : null);
      if (ligado) { var ex = document.getElementById("px-ex"); if (ex) ex.open = true; }
    });
    // a pergunta mudou por outro caminho (pergunta pronta, link novo, voltar do navegador)
    document.addEventListener("onde:arq", function () {
      var a = ONDE.arqAtual(); if (a && ligado && JSON.stringify(a) === JSON.stringify(A)) return;
      if (!a && !ligado) return;
      ligado = !!a; if (a) { A = limpo(a); campos(); } pintar();
    });
    campos(); pintar();
  }
  montar();
})();
