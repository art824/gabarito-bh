/* v7 (24/12/2026): a pergunta é UMA FRASE que se edita, e a resposta fica logo embaixo, na mesma tela.
   Só reorganiza a página: os botões de filtro são os mesmos (onde.js continua dono da lógica), mudados para dentro
   de menus que abrem nas palavras da frase. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); }, b = document.body;
  var painel = $("v6-painel"), rolo = $("v6-rolo"), abas = $("v6-abas"), cab = document.querySelector(".v6-cab");
  if (!painel || !rolo || !abas || !cab) return;
  b.classList.add("onde-frase");

  /* o texto de cada valor DENTRO da frase (o menu mostra o nome completo e o termo técnico) */
  var TXT = {
    c: { "": "qualquer tanto", baixo: "pouco", medio: "médio", alto: "muito" },
    z: { "": "qualquer tipo de área", pref: "áreas que a lei quer adensar", mod: "áreas que a lei quer segurar", pres: "áreas verdes a preservar", cent: "centros de comércio regionais", social: "vilas e conjuntos" },
    a: { "0-360": "com até 360 m²", "360-1000": "com 360 a 1.000 m²", "1000-": "com mais de 1.000 m²" },
    pt: { sim: "protegidos pelo patrimônio" }, ad: { sim: "com regra especial (ADE)" }, ce: { sim: "num eixo de comércio" }, rs: { sim: "com risco mapeado" }
  };
  var MAIS = { a: "tamanho", pt: "patrimônio", ad: "regra especial", ce: "comércio", rs: "risco" };

  var cx = document.createElement("div");
  cx.className = "fr"; cx.dataset.aba = "perguntar";
  cx.innerHTML =
    '<p class="fr-frase" id="fr-frase">Mostre os lotes onde a lei deixa construir <button type="button" class="fr-p" data-m="c"></button> em ' +
    '<button type="button" class="fr-p" data-m="z"></button>, <button type="button" class="fr-p" data-m="lugar"></button><span id="fr-mais-txt"></span>.</p>' +
    '<div class="fr-mais" role="group" aria-label="Acrescentar uma condição"><span class="k">Acrescentar</span>' +
    Object.keys(MAIS).map(function (k) { return '<button type="button" class="fr-add" data-m="' + k + '">+ ' + MAIS[k] + "</button>"; }).join("") + "</div>" +
    '<div class="fr-resp" aria-live="polite"><div class="fr-num"><b id="fr-n">—</b><span id="fr-de">&nbsp;</span></div>' +
    '<div class="fr-barra" aria-hidden="true"><i id="fr-fatia"></i></div></div>' +
    '<div class="fr-onde"><div><p class="k">Por regional <span>passe o mouse para ver no mapa, clique para voar</span></p><ol class="fr-regs" id="fr-regs"></ol></div>' +
    '<div><p class="k" id="fr-bt">Bairros com mais lotes</p><ol class="fr-bairros" id="fr-bairros"></ol></div></div>' +
    '<p class="fr-nota" id="fr-nota"></p>' +
    '<details class="fr-ideias"><summary>Sem ideia? Comece por uma pergunta pronta</summary></details>';
  rolo.insertBefore(cx, rolo.firstChild);
  cx.querySelector(".fr-ideias").appendChild($("prontas"));
  cab.hidden = true;

  /* ---------- menus: o fieldset de cada filtro, tirado do formulário ---------- */
  var menus = {}, aberto = null;
  function menu(k, conteudo) {
    var m = document.createElement("div");
    m.className = "fr-menu"; m.hidden = true; m.id = "fr-m-" + k; m.appendChild(conteudo);
    cx.appendChild(m); menus[k] = m;
  }
  ["c", "z", "a", "pt", "ad", "ce", "rs"].forEach(function (k) { var f = document.querySelector('.q[data-c="' + k + '"]'); if (f) menu(k, f); });
  menu("lugar", document.querySelector(".q-lugar"));
  cx.querySelectorAll("[data-m]").forEach(function (x) { x.setAttribute("aria-haspopup", "true"); x.setAttribute("aria-expanded", "false"); x.setAttribute("aria-controls", "fr-m-" + x.dataset.m); });

  function fechar(foco) {
    if (!aberto) return;
    var a = aberto; aberto = null;
    a.m.classList.remove("aberto"); a.bt.setAttribute("aria-expanded", "false"); a.bt.classList.remove("em-uso");
    setTimeout(function () { if (!aberto || aberto.m !== a.m) a.m.hidden = true; }, 200);
    if (foco) a.bt.focus({ preventScroll: true });
  }
  function abrir(bt) {
    var k = bt.dataset.m, m = menus[k]; if (!m) return;
    if (aberto && aberto.bt === bt) return fechar();
    fechar();
    m.hidden = false; bt.setAttribute("aria-expanded", "true"); bt.classList.add("em-uso");
    // embaixo da palavra, sem sair do painel
    var c = cx.getBoundingClientRect(), r = bt.getClientRects(), u = r[r.length - 1], larg = m.offsetWidth;
    m.style.left = Math.max(12, Math.min(u.left - c.left, c.width - larg - 12)) + "px"; m.style.top = (u.bottom - c.top + 8) + "px";
    aberto = { bt: bt, m: m };
    requestAnimationFrame(function () { m.classList.add("aberto"); });
    var sel = m.querySelector("button.ativo") || m.querySelector("button, input"); if (sel) sel.focus({ preventScroll: true });
    var sobra = m.getBoundingClientRect().bottom - rolo.getBoundingClientRect().bottom + 12;
    if (sobra > 0) rolo.scrollBy({ top: sobra, behavior: "smooth" });
  }
  cx.addEventListener("click", function (e) {
    var bt = e.target.closest(".fr-p, .fr-add"); if (bt) { e.preventDefault(); return abrir(bt); }
  });
  document.addEventListener("click", function (e) {
    if (!aberto) return;
    if (aberto.m.contains(e.target)) { if (e.target.closest("button")) setTimeout(function () { fechar(true); }, 140); return; }   // escolheu: fecha
    if (!e.target.closest(".fr-p, .fr-add")) fechar();
  });
  document.addEventListener("keydown", function (e) {
    if (!aberto) return;
    if (e.key === "Escape") { e.stopPropagation(); return fechar(true); }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    var l = Array.prototype.slice.call(aberto.m.querySelectorAll("button")), i = l.indexOf(document.activeElement);
    if (i < 0) return; e.preventDefault(); l[(i + (e.key === "ArrowDown" ? 1 : l.length - 1)) % l.length].focus();
  }, true);
  var campo = $("bairro"); if (campo) campo.addEventListener("change", function () { setTimeout(function () { fechar(); }, 250); });

  /* ---------- a frase e a resposta acompanham o estado ---------- */
  function valor(k) { var x = menus[k] && menus[k].querySelector("button.ativo"); return x ? x.dataset.v || "" : ""; }
  function trocar(el, t) {
    if (el.textContent === t) return;
    el.textContent = t; el.classList.remove("fr-mudou"); void el.offsetWidth; el.classList.add("fr-mudou");
  }
  function frase() {
    trocar(cx.querySelector('.fr-p[data-m="c"]'), TXT.c[valor("c")]);
    trocar(cx.querySelector('.fr-p[data-m="z"]'), TXT.z[valor("z")]);
    var l = window.ONDE && ONDE.lugarAtual && ONDE.lugarAtual();
    trocar(cx.querySelector('.fr-p[data-m="lugar"]'), l ? (l.tipo === "regional" ? "na regional " + l.nome : "no bairro " + l.nome) : "em toda BH");
    var ex = Object.keys(MAIS).filter(function (k) { return valor(k); }), alvo = $("fr-mais-txt"), chave = ex.map(function (k) { return k + valor(k); }).join();
    if (alvo.dataset.k !== chave) {
      alvo.dataset.k = chave;
      alvo.innerHTML = ex.map(function (k, i) { return (i === ex.length - 1 && ex.length > 1 ? " e " : ", ") + '<button type="button" class="fr-p fr-mudou" data-m="' + k + '">' + TXT[k][valor(k)] + "</button>"; }).join("");
    }
    cx.querySelectorAll(".fr-add").forEach(function (x) { x.hidden = ex.indexOf(x.dataset.m) >= 0; });
    cx.querySelector(".fr-mais").hidden = ex.length === Object.keys(MAIS).length;
  }
  var nAtual = 0, animN = 0;
  function contar(para) {
    cancelAnimationFrame(animN);
    var de = nAtual, t0 = performance.now(), el = $("fr-n");
    (function p(t) {
      var k = Math.max(0, Math.min(1, (t - t0) / 700)), e = 1 - Math.pow(1 - k, 3); nAtual = Math.round(de + (para - de) * e);
      el.textContent = nAtual.toLocaleString("pt-BR"); if (k < 1) animN = requestAnimationFrame(p);
    })(t0);
  }
  var pct = function (x) { if (x > 0 && x < 0.1) return "< 0,1%"; return x.toLocaleString("pt-BR", { maximumFractionDigits: x < 10 ? 1 : 0 }) + "%"; };
  function resposta() {
    if (!window.ONDE || !ONDE.ultima || !ONDE.ultima()) return;
    var m = ONDE.ultima(), rc = ONDE.rc(), n = parseInt(($("r-total").textContent || "").replace(/\D/g, ""), 10);
    if (!isFinite(n) || !rc) return;
    contar(n); $("fr-conta").textContent = n.toLocaleString("pt-BR");
    $("fr-de").textContent = ($("r-de").textContent || "").replace(/\s+/g, " ") || "\u00a0";
    var f = parseFloat((($("r-de").textContent || "").match(/([\d.,]+)\s*%/) || [0, "0"])[1].replace(/\./g, "").replace(",", ".")) || 0;
    $("fr-fatia").style.transform = "scaleX(" + Math.max(n ? 0.004 : 0, f / 100) + ")";
    var nomes = ONDE.regNomes.filter(function (x) { return x !== "Hipercentro"; }), max = Math.max.apply(null, rc.pct.concat([0.0001]));
    var l = ONDE.lugarAtual(), ul = $("fr-regs");
    if (!ul.children.length) ul.innerHTML = nomes.map(function (x) { return '<li><button type="button" data-reg="' + x + '" data-voa="' + x + '"><span>' + x + '</span><i><u></u></i><em class="mono"></em></button></li>'; }).join("");
    var ordem = nomes.map(function (_, j) { return j; }).sort(function (p, q) { return rc.pct[q] - rc.pct[p]; });
    ordem.forEach(function (j, pos) { ul.querySelector('[data-voa="' + nomes[j] + '"]').parentNode.style.setProperty("--pos", pos); });
    nomes.forEach(function (x, j) {
      var bt = ul.querySelector('[data-voa="' + x + '"]');
      bt.querySelector("u").style.transform = "scaleX(" + (rc.pct[j] / max).toFixed(4) + ")"; bt.querySelector("em").textContent = pct(rc.pct[j]);
      bt.title = rc.por[j].toLocaleString("pt-BR") + " lotes"; bt.classList.toggle("sel", !!(l && l.tipo === "regional" && l.nome === x));
    });
    var bs = document.querySelectorAll("#bairros li .b-nome");
    $("fr-bt").textContent = l && l.tipo === "regional" ? "Bairros da regional " + l.nome : l ? "O bairro escolhido" : "Bairros com mais lotes";
    $("fr-bairros").innerHTML = Array.prototype.slice.call(bs, 0, 9).map(function (x) {
      var q = x.closest("li").querySelector(".b-n"), nome = x.textContent;
      return "<li>" + (x.dataset.bairro ? '<button type="button" data-bairro="' + x.dataset.bairro.replace(/"/g, "&quot;") + '">' + nome.replace(/</g, "&lt;") + "</button>" : "<span>" + nome.replace(/</g, "&lt;") + "</span>") + '<em class="mono">' + (q ? q.textContent : "") + "</em></li>";
    }).join("") || '<li class="fr-vazio">Nenhum lote responde. Afrouxe um filtro.</li>';
    var nv = ONDE.arqAtual() ? m.nvArq || 0 : parseInt(($("r-nv").textContent || "").replace(/\D/g, ""), 10) || 0;
    $("fr-nota").textContent = (nv ? nv.toLocaleString("pt-BR") + " lotes ficaram fora da conta por falta de dado (não verificado). " : "") + "Para consulta e estudo: não substitui a consulta oficial à Prefeitura.";
  }
  /* clicar numa regional da lista: voa até ela (o clique normal de onde.js só filtraria) */
  $("fr-regs").addEventListener("click", function (e) {
    var bt = e.target.closest("[data-voa]"); if (!bt) return;
    var rot = Array.prototype.find.call(document.querySelectorAll(".voo-rot b"), function (x) { return x.textContent === bt.dataset.voa; });
    if (rot) { e.stopPropagation(); rot.closest("button").click(); }
  }, true);

  var pend = 0;
  function tudo() { clearTimeout(pend); pend = setTimeout(function () { frase(); resposta(); }, 30); }
  new MutationObserver(tudo).observe($("r-total"), { childList: true, characterData: true, subtree: true });
  new MutationObserver(tudo).observe($("resumo"), { childList: true, characterData: true, subtree: true });
  new MutationObserver(tudo).observe($("bairros"), { childList: true });

  /* ---------- abas: Pergunta · Lotes · Sobre ("resposta" agora mora na primeira) ---------- */
  abas.querySelector('[data-aba="perguntar"]').innerHTML = 'Pergunta e resposta <b class="v6-conta fr-conta" id="fr-conta">—</b>';
  abas.querySelector('[data-aba="resposta"]').hidden = true;
  function ligarAbas() {
    if (!window.V6Abas) return setTimeout(ligarAbas, 60);
    var ir = V6Abas.ir; V6Abas.ir = function (a, r) { return ir(a === "resposta" ? "perguntar" : a, r); };
  }
  ligarAbas(); tudo();
})();
