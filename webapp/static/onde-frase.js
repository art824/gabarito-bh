/* "Explorar a cidade": o painel em três passos.
     1. A cidade: o bairro da pessoa (ou a pergunta, numa frase que se edita) e a resposta nas nove regionais.
     2. Um lugar: a resposta ali, os bairros e exemplos de lotes.
     3. Um lote: o que a lei permite e as três portas da ficha (A lei, Estudar, Levar).
   onde.js continua dono da pergunta e da contagem; onde-voo.js, do mapa. Aqui só se desenha o passo. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); }, b = document.body;
  var painel = $("v6-painel"), rolo = $("v6-rolo"), cx = $("px-pergunta");
  if (!painel || !rolo || !cx) return;
  b.classList.add("onde-frase");
  if (window.GabaritoLiberado) document.documentElement.classList.add("liberado");
  var reduz = ({ matches: false }).matches;

  var TXT = {
    c: { "": "qualquer tanto", baixo: "pouco", medio: "médio", alto: "muito" },
    z: { "": "qualquer tipo de área", pref: "áreas que a lei quer adensar", mod: "áreas que a lei quer segurar", pres: "áreas verdes a preservar", cent: "centros de comércio regionais", social: "vilas e conjuntos" },
    a: { "0-360": "com até 360 m²", "360-1000": "com 360 a 1.000 m²", "1000-": "com mais de 1.000 m²" },
    pt: { sim: "protegidos pelo patrimônio" }, ad: { sim: "com regra especial (ADE)" }, ce: { sim: "num eixo de comércio" }, rs: { sim: "com risco mapeado" }
  };
  var MAIS = ["a", "pt", "ad", "ce", "rs"];
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var fmt = function (n) { return n.toLocaleString("pt-BR"); };
  var pct = function (x) { if (x > 0 && x < 0.1) return "< 0,1%"; if (x > 99.5 && x < 100) return "> 99%"; return x.toLocaleString("pt-BR", { maximumFractionDigits: x < 10 ? 1 : 0 }) + "%"; };
  var O = function () { return window.ONDE; };

  /* ---------- o passo ---------- */
  var passo = "cidade", lote = null, sobre = false, chaveLugar = "", restaurando = false, primeira = true, tTroca = 0;
  function lugar() { return O() && O().lugarAtual() || null; }
  function chave() { var l = lugar(); return l ? l.tipo + ":" + l.nome : ""; }
  function nivel() { return lote ? 3 : lugar() ? 2 : 1; }
  /* o que se usa no Explorar (só o nome do passo: nunca o lugar nem o lote). Travado ("em breve"), onde-breve.js barra o clique antes */
  var passoMedido = "cidade";
  function medirUso(n) { try { if (window.gtag) window.gtag("event", n); } catch (e) {} }
  document.addEventListener("click", function (e) {
    if (!e.target.closest) return;
    if (e.target.closest("[data-q]")) medirUso("explorar_pergunta");
    else if (e.target.closest(".ops button")) medirUso("explorar_filtro");
  }, true);
  function arrumar() {
    var novo = sobre ? "sobre" : lote ? "lote" : lugar() ? "lugar" : "cidade", l = lugar(), n = nivel();
    b.dataset.nivel = n;
    var t = painel.querySelectorAll(".px-trilha button");
    t[1].disabled = !l; t[2].disabled = !lote;
    $("px-t-lugar").textContent = l ? l.nome : "Um lugar";
    $("px-s-lugar").textContent = l ? l.tipo : "bairro ou regional";
    $("px-doc").textContent = sobre ? "Fontes e limites" : lote ? "Ficha do lote" : l ? "Ficha do " + (l.tipo === "bairro" ? "bairro" : "lugar") : "Ficha da cidade";
    var atual = lote ? "lote" : l ? "lugar" : "cidade";
    if (atual !== passoMedido) { passoMedido = atual; if (atual !== "cidade") medirUso("explorar_" + atual); }
    Array.prototype.forEach.call(t, function (x) { if (x.dataset.p === atual && !sobre) x.setAttribute("aria-current", "step"); else x.removeAttribute("aria-current"); });
    $("px-info").setAttribute("aria-pressed", sobre);
    /* quem está vendo um lote (no celular, também um lugar) não é interrompido pelo aviso de apoio */
    var ocupado = n === 3 || (n === 2 && innerWidth <= 780);
    if (ocupado) { b.classList.add("no-palco"); document.dispatchEvent(new CustomEvent("gab:palco")); } else b.classList.remove("no-palco");
    var alvo = novo + (novo === "lugar" ? ":" + l.tipo : "");
    if (alvo === painel.dataset.alvo) return;
    var antes = painel.dataset.alvo; painel.dataset.alvo = alvo; passo = novo;
    clearTimeout(tTroca);
    var trocar = function () {
      painel.dataset.passo = novo;
      Array.prototype.forEach.call(rolo.querySelectorAll("[data-em]"), function (x) { x.hidden = x.dataset.em.split(" ").indexOf(novo) < 0; });
      Array.prototype.forEach.call(rolo.querySelectorAll("[data-so]"), function (x) { x.hidden = x.dataset.so !== novo; });
      if (novo === "lugar") $("px-bairros").hidden = l.tipo !== "regional";
      if (novo === "cidade" || novo === "lugar") { $("px-ex").open = novo === "lugar"; $("px-ex").querySelector("summary").textContent = novo === "lugar" ? "Exemplos de lotes daqui" : "Ver exemplos de lotes"; }
      $("px-ajustar").open = !!O() && !!O().arqAtual(); fechar();
      rolo.scrollTop = 0; rolo.classList.remove("px-sai");
      if (!antes) return;
      rolo.classList.remove("px-entra"); void rolo.offsetWidth; rolo.classList.add("px-entra");
      setTimeout(function () { rolo.classList.remove("px-entra"); }, 420);
    };
    if (!antes || reduz) return trocar();
    rolo.classList.add("px-sai"); tTroca = setTimeout(trocar, 160);
  }

  /* ---------- o lote ---------- */
  function mostrarLote(l, i) {
    var k = O().quadrados()[l.quad], d = { i: i, lat: l.lat, lon: l.lon, quadra: k[0] + "_" + k[1] };
    var novo = !lote || lote.i !== i;
    lote = d; sobre = false; chaveLugar = chave();
    if (novo) {
      var el = $("px-lote"); el.innerHTML = O().htmlLote(l);
      O().contornos(l.quad).then(function (c) { if (lote && lote.i === i) el.querySelector(".px-des").innerHTML = O().desenho(c[i]); }, function () { if (lote && lote.i === i) el.querySelector(".px-des").innerHTML = O().desenho(null); });
      O().lote(d);
      painel.dataset.alvo = painel.dataset.alvo === "lote" ? "outro" : painel.dataset.alvo;
      b.classList.remove("v6-fechado");
    }
    arrumar();
  }
  function largarLote() {
    if (!lote) return;
    lote = null; restaurando = false;
    O().lote(null); arrumar();
  }
  function fecharLote() {
    if (!lote) return;
    largarLote();
    if (window.OndeVoo && OndeVoo.fecharLote) OndeVoo.fecharLote();
  }
  function pedirLote(d) {
    restaurando = false;
    O().linha(d.i).then(function (l) { mostrarLote(l, d.i); });
    if (window.OndeVoo && OndeVoo.verLote) OndeVoo.verLote(d);
  }
  /* link ou "voltar" da ficha com um lote no endereço: o painel abre nele na hora, a câmera vai quando o mapa puder */
  function restaurar(d) {
    var q = O().quadrados().some(function (k) { return k[0] + "_" + k[1] === d.quadra; });
    if (!q || !(d.i >= 0)) return O().lote(null);
    restaurando = true;
    O().linha(d.i).then(function (l) {
      if (!restaurando) return;
      if (!l || Math.abs(l.lat - d.lat) > 0.0002) { restaurando = false; return O().lote(null); }   // os dados mudaram: o número não é mais o mesmo lote
      mostrarLote(l, d.i);
      var t0 = Date.now();
      (function esperar() {
        if (!restaurando) return;
        if (window.OndeVoo && OndeVoo.pronto && OndeVoo.pronto()) { OndeVoo.verLote(d); restaurando = false; return; }
        if (Date.now() - t0 < 30000) setTimeout(esperar, 600); else restaurando = false;
      })();
    });
  }

  /* ---------- voltar ---------- */
  function recuar() {
    var l = lugar();
    if (sobre) { sobre = false; return arrumar(); }
    if (lote) return fecharLote();
    if (l) O().lugar(l.tipo === "bairro" ? O().regionalDe(l.nome) : null);
  }
  function irPara(p) {
    restaurando = false;
    if (p === "lote") { sobre = false; return arrumar(); }
    if (p === "lugar") { if (sobre) sobre = false; if (lote) { if (lugar()) return voltarPasso(); fecharLote(); } return arrumar(); }
    sobre = false;
    if (nivel() > 1 && history.state && history.state.prof) return history.go(-history.state.prof);   // volta ao começo do passeio
    fecharLote(); if (lugar()) O().lugar(null); arrumar();
  }
  // um passo para trás: se o passo entrou no histórico, o "voltar" do navegador e o da página são o mesmo
  function voltarPasso() {
    var st = history.state;
    if (st && st.prof && st.nivel === nivel()) return history.back();
    recuar();
  }
  window.gabVoltarExplorar = function () {   // chamado pelo ouvinte de popstate do base.html (que esconde o evento do GA4)
    var st = history.state; if (!st || !st.nivel || !O()) return;
    if (st.nivel > nivel()) return;                        // "avançar": o endereço já diz; nada a desfazer
    if (st.nivel === nivel()) return void (st.prof && history.back());   // passo que já tinha sido fechado pela tela: pula
    restaurando = false; sobre = false;
    O().sem(function () {
      if (st.nivel === 1 && lugar()) O().lugar(null);
      fecharLote();
    });
    arrumar();
  };
  $("px-info").addEventListener("click", function () { sobre = !sobre; b.classList.remove("v6-fechado"); arrumar(); });
  painel.querySelector(".px-topo").addEventListener("click", function (e) {
    var x = e.target.closest("[data-p]"); if (!x) return;
    b.classList.remove("v6-fechado");
    irPara(x.dataset.p);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !aberto && (sobre || (lote && painel.contains(e.target)))) voltarPasso(); });
  $("prancha").addEventListener("click", function (e) {
    var x = e.target.closest(".px-lin"); if (!x) return;
    pedirLote({ i: +x.dataset.i, quadra: x.dataset.quadra, lat: +x.dataset.lat, lon: +x.dataset.lon });
  });

  /* ---------- menus: os filtros abrem nas palavras da frase ---------- */
  var aberto = null;
  cx.querySelectorAll("[data-m]").forEach(function (x) { x.setAttribute("aria-haspopup", "true"); x.setAttribute("aria-expanded", "false"); x.setAttribute("aria-controls", "fr-m-" + x.dataset.m); });
  function fechar(foco) {
    if (!aberto) return;
    var a = aberto; aberto = null;
    a.m.classList.remove("aberto"); a.bt.setAttribute("aria-expanded", "false"); a.bt.classList.remove("em-uso");
    setTimeout(function () { if (!aberto || aberto.m !== a.m) a.m.hidden = true; }, 200);
    if (foco) a.bt.focus({ preventScroll: true });
  }
  function abrir(bt) {
    var m = $("fr-m-" + bt.dataset.m); if (!m) return;
    if (aberto && aberto.bt === bt) return fechar();
    fechar();
    m.hidden = false; bt.setAttribute("aria-expanded", "true"); bt.classList.add("em-uso");
    var c = cx.getBoundingClientRect(), r = bt.getClientRects(), u = r[r.length - 1], larg = m.offsetWidth;
    m.style.left = Math.max(12, Math.min(u.left - c.left, c.width - larg - 12)) + "px"; m.style.top = (u.bottom - c.top + 8) + "px";
    aberto = { bt: bt, m: m };
    requestAnimationFrame(function () { m.classList.add("aberto"); });
    var sel = m.querySelector("button.ativo") || m.querySelector("button, input"); if (sel) sel.focus({ preventScroll: true });
    var sobra = m.getBoundingClientRect().bottom - rolo.getBoundingClientRect().bottom + 12;
    if (sobra > 0) rolo.scrollBy({ top: sobra, behavior: reduz ? "auto" : "smooth" });
  }
  cx.addEventListener("click", function (e) {
    var bt = e.target.closest(".fr-p, .fr-add"); if (bt) { e.preventDefault(); return abrir(bt); }
  });
  document.addEventListener("click", function (e) {
    if (!aberto) return;
    if (aberto.m.contains(e.target)) { if (e.target.closest("button")) setTimeout(function () { fechar(true); }, 140); return; }
    if (!e.target.closest(".fr-p, .fr-add")) fechar();
  });
  document.addEventListener("keydown", function (e) {
    if (!aberto) return;
    if (e.key === "Escape") { e.stopPropagation(); return fechar(true); }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    var l = Array.prototype.slice.call(aberto.m.querySelectorAll("button")), i = l.indexOf(document.activeElement);
    if (i < 0) return; e.preventDefault(); l[(i + (e.key === "ArrowDown" ? 1 : l.length - 1)) % l.length].focus();
  }, true);
  /* digitar o bairro: no celular a gaveta sobe, para a lista de sugestões e a resposta não ficarem sob o teclado */
  $("bairro").addEventListener("focus", function () { if (innerWidth <= 780) b.classList.add("v6-alta"); });
  $("bairro").addEventListener("change", function () { this.blur(); b.classList.remove("v6-alta"); });

  /* ---------- a frase e a resposta ---------- */
  function valor(k) { var x = $("fr-m-" + k).querySelector("button.ativo"); return x ? x.dataset.v || "" : ""; }
  function trocarTxt(el, t) {
    if (el.textContent === t) return;
    el.textContent = t; el.classList.remove("fr-mudou"); void el.offsetWidth; el.classList.add("fr-mudou");
  }
  function frase() {
    var arq = O().arqAtual(), l = lugar();
    trocarTxt(cx.querySelector('.fr-p[data-m="c"]'), TXT.c[valor("c")]);
    trocarTxt(cx.querySelector('.fr-p[data-m="z"]'), TXT.z[valor("z")]);
    trocarTxt(cx.querySelector('.fr-p[data-m="lugar"]'), l ? (l.tipo === "regional" ? "na regional " + l.nome : "no bairro " + l.nome) : "em toda BH");
    var ex = MAIS.filter(function (k) { return valor(k); }), alvo = $("fr-mais-txt"), ch = ex.map(function (k) { return k + valor(k); }).join();
    if (alvo.dataset.k !== ch) {
      alvo.dataset.k = ch;
      alvo.innerHTML = ex.map(function (k, i) { return (i === ex.length - 1 && ex.length > 1 ? " e " : ", ") + '<button type="button" class="fr-p fr-mudou" data-m="' + k + '">' + TXT[k][valor(k)] + "</button>"; }).join("");
    }
    cx.querySelectorAll(".fr-add").forEach(function (x) { x.hidden = ex.indexOf(x.dataset.m) >= 0; });
    cx.querySelector(".fr-mais").hidden = !!arq || ex.length === MAIS.length;
  }
  var nAtual = 0, animN = 0;
  function contar(para) {
    cancelAnimationFrame(animN);
    var de = nAtual, t0 = performance.now(), el = $("fr-n");
    (function p(t) {
      var k = reduz ? 1 : Math.max(0, Math.min(1, (t - t0) / 700)), e = 1 - Math.pow(1 - k, 3); nAtual = Math.round(de + (para - de) * e);
      el.textContent = fmt(nAtual); if (k < 1) animN = requestAnimationFrame(p);
    })(t0);
  }
  function resposta(m, rc) {
    $("resumo").classList.add("sr"); 
    if (chave() !== chaveLugar && !restaurando) { chaveLugar = chave(); if (lote) { lote = null; O().lote(null); } sobre = false; }
    frase();
    var l = lugar(), ref = !$("origem").hidden, f = m.total / (m.base || 1) * 100;
    contar(m.total);
    $("fr-de").textContent = "lotes (" + pct(f) + " dos " + fmt(m.base) + (l ? (l.tipo === "regional" ? " da regional)" : " do bairro)") : " de BH)");
    /* vindo da ficha, a conta é só entre os parecidos: porcentagem daria sempre 100% e enganaria */
    if (ref) $("fr-de").textContent = "lotes parecidos com o da ficha";
    cx.querySelector(".fr-barra").hidden = ref;
    $("fr-fatia").style.transform = "scaleX(" + Math.max(m.total ? 0.004 : 0, f / 100) + ")";
    var medida = ref ? rc.por : rc.pct, nomes = O().regNomes.filter(function (x) { return x !== "Hipercentro"; }), max = Math.max.apply(null, medida.concat([0.0001])), ul = $("fr-regs");
    if (!ul.children.length) ul.innerHTML = nomes.map(function (x) { return '<li><button type="button" data-reg="' + x + '"><span>' + x + '</span><i><u></u></i><em class="mono"></em></button></li>'; }).join("");
    var ordem = nomes.map(function (_, j) { return j; }).sort(function (p, q) { return medida[q] - medida[p]; });
    ordem.forEach(function (j, pos) { ul.querySelector('[data-reg="' + nomes[j] + '"]').parentNode.style.setProperty("--pos", pos); });
    nomes.forEach(function (x, j) {
      var bt = ul.querySelector('[data-reg="' + x + '"]');
      bt.querySelector("u").style.transform = "scaleX(" + (medida[j] / max).toFixed(4) + ")"; bt.querySelector("em").textContent = ref ? fmt(rc.por[j]) : pct(rc.pct[j]);
      bt.title = fmt(rc.por[j]) + (ref ? " lotes parecidos" : " lotes (" + pct(rc.pct[j]) + " dos lotes da regional)");
    });
    var cmp = $("px-compara"), jp = nomes.indexOf("Pampulha"), jc = nomes.indexOf("Centro-Sul");
    cmp.hidden = !(O().compara() && !l);
    cmp.textContent = "Comparando: são " + pct(rc.pct[jc]) + " dos lotes da Centro-Sul e " + pct(rc.pct[jp]) + " dos da Pampulha.";
    var nb = O().meta.dicts.bairros, todos = m.bairros;
    $("fr-bt").textContent = "Bairros com mais lotes" + (m.nBairros > 1 ? " · " + m.nBairros + " com algum" : "");
    $("fr-bairros").innerHTML = todos.slice(0, 6).map(function (x) {
      var nome = x[0] < nb.length ? nb[x[0]] : null;
      return "<li>" + (nome ? '<button type="button" data-bairro="' + esc(nome) + '">' + esc(nome) + "</button>" : "<span>Bairro não verificado</span>") + '<em class="mono">' + fmt(x[1]) + "</em></li>";
    }).join("") || '<li class="fr-vazio">Nenhum lote responde. Afrouxe a pergunta.</li>';
    var nv = O().arqAtual() ? m.nvArq || 0 : m.fora.z + m.fora.c + m.fora.pt + m.fora.rs;
    $("fr-nota").textContent = (nv ? fmt(nv) + (nv === 1 ? " lote ficou" : " lotes ficaram") + " fora da conta por falta de dado (não verificado). " : "") + "Para consulta e estudo: não substitui a consulta oficial à Prefeitura.";
    arrumar();
    if (primeira) { primeira = false; var d = O().loteNoLink(); if (d) restaurar(d); }
  }
  window.OndePassos = {
    resposta: resposta,
    lote: function (l, i) { restaurando = false; mostrarLote(l, i); },
    semLote: function () { if (!restaurando) largarLote(); },
    pronta: function (pedeBairro) {
      sobre = false; fecharLote(); $("px-ajustar").open = false; rolo.scrollTo({ top: 0, behavior: reduz ? "auto" : "smooth" });
      if (pedeBairro) { if (lugar()) O().lugar(null); setTimeout(function () { $("bairro").focus({ preventScroll: true }); }, 400); }
    }
  };
  /* o mapa pede para o painel aparecer (tocaram numa regional com ele recolhido) */
  window.V6Abas = { ir: function () { sobre = false; b.classList.remove("v6-fechado"); } };
  arrumar();
})();
