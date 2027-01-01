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
    pt: { sim: "protegidos pelo patrimônio" }, ad: { sim: "com regra especial (ADE)" }, ce: { sim: "numa centralidade local" }, rs: { sim: "com risco mapeado" }
  };
  var MAIS = ["a", "pt", "ad", "ce", "rs"], TODOS = ["c", "z"].concat(MAIS);
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var fmt = function (n) { return n.toLocaleString("pt-BR"); };
  var pct = function (x) { if (x > 0 && x < 0.1) return "< 0,1%"; if (x > 99.5 && x < 100) return "> 99%"; return x.toLocaleString("pt-BR", { maximumFractionDigits: x < 10 ? 1 : 0 }) + "%"; };
  var O = function () { return window.ONDE; };

  /* ---------- o passo ---------- */
  var passo = "cidade", vazio = null, lote = null, sobre = false, chaveLugar = "", restaurando = false, primeira = true, tTroca = 0;
  function lugar() { return O() && O().lugarAtual() || null; }
  function chave() { var l = lugar(); return l ? l.tipo + ":" + l.nome : ""; }
  function nivel() { return lote ? 3 : lugar() ? 2 : 1; }
  /* o que se usa no Explorar (só o nome do passo: nunca o lugar nem o lote). */
  var passoMedido = "cidade";
  function medirUso(n) { try { if (window.gtag) window.gtag("event", n); } catch (e) {} }
  document.addEventListener("click", function (e) {
    if (!e.target.closest) return;
    if (e.target.closest("[data-q]")) medirUso("explorar_pergunta");
    else if (e.target.closest(".ops button")) medirUso("explorar_filtro");
  }, true);
  function arrumar() {
    var l = lugar(), n = nivel();
    if ((vazio === "lugar" && l) || (vazio === "lote" && lote)) vazio = null;
    var novo = sobre ? "sobre" : vazio === "lote" ? "semlote" : vazio === "lugar" ? "lugar" : lote ? "lote" : l ? "lugar" : "cidade";
    b.dataset.nivel = n;
    var t = painel.querySelectorAll(".px-trilha button");
    $("px-t-lugar").textContent = l ? l.nome : "Um lugar";
    $("px-s-lugar").textContent = l ? l.tipo : "bairro ou regional";
    var atual = vazio || (lote ? "lote" : l ? "lugar" : "cidade");
    cx.classList.toggle("escolha", vazio === "lugar");
    if (atual !== passoMedido) { passoMedido = atual; if (atual !== "cidade") medirUso("explorar_" + atual); }
    Array.prototype.forEach.call(t, function (x) { if (x.dataset.p === atual && !sobre) x.setAttribute("aria-current", "step"); else x.removeAttribute("aria-current"); });
    $("px-info").setAttribute("aria-pressed", sobre);
    var ac = $("px-acima"), rg = l && l.tipo === "bairro" && O().regionalDe(l.nome); ac.hidden = !rg;
    if (rg) { ac.dataset.reg = rg; ac.textContent = "← Regional " + rg; } else delete ac.dataset.reg;
    /* quem está vendo um lote (no celular, também um lugar) não é interrompido pelo aviso de apoio */
    var ocupado = n === 3 || (n === 2 && innerWidth <= 780);
    if (ocupado) { b.classList.add("no-palco"); document.dispatchEvent(new CustomEvent("gab:palco")); } else b.classList.remove("no-palco");
    var alvo = novo + (novo === "lugar" ? ":" + (l ? l.tipo : "escolha") : "");
    if (alvo === painel.dataset.alvo) return;
    var antes = painel.dataset.alvo; painel.dataset.alvo = alvo; passo = novo;
    clearTimeout(tTroca);
    var trocar = function () {
      painel.dataset.passo = novo;
      Array.prototype.forEach.call(rolo.querySelectorAll("[data-em]"), function (x) { x.hidden = x.dataset.em.split(" ").indexOf(novo) < 0; });
      Array.prototype.forEach.call(rolo.querySelectorAll("[data-so]"), function (x) { x.hidden = x.dataset.so.split(" ").indexOf(novo) < 0; });
      if (novo === "lugar") { $("px-bairros").hidden = !!l && l.tipo !== "regional"; }
      if (!l) Array.prototype.forEach.call(rolo.querySelectorAll(".px-lugar-cab, #px-retrato"), function (x) { x.hidden = true; });
      if (novo === "cidade" || novo === "lugar") { $("px-ex").open = !!l && l.tipo === "bairro"; $("px-ex").querySelector("summary").textContent = novo === "lugar" ? "Lotes daqui" : "Ver exemplos de lotes"; }
      $("px-bairros").classList.remove("tudo");
      if (O()) filtros(!!O().arqAtual()); fechar();
      rolo.scrollTop = 0; rolo.classList.remove("px-sai");
      if (!antes) return;
      rolo.classList.remove("px-entra"); void rolo.offsetWidth; rolo.classList.add("px-entra");
      setTimeout(function () { rolo.classList.remove("px-entra"); }, 420);
    };
    if (novo === "semlote") amostra();
    if (novo === "lugar" && l) retrato();
    if (!antes || reduz) return trocar();
    rolo.classList.add("px-sai"); tTroca = setTimeout(trocar, 160);
  }

  /* ---------- as abas sem escolha feita, e o retrato do lugar ---------- */
  function amostra() {
    var u = O() && O().ultima(); if (!u) return;
    var html = O().exemplos(6);
    $("px-semlote-k").hidden = !html;
    if ($("px-amostra").dataset.h !== html) { $("px-amostra").dataset.h = html; $("px-amostra").innerHTML = html; vestirLotes(); }
  }
  var pedidoR = 0;
  function retrato() {
    var l = lugar(); if (!l || !O()) return;
    var meu = ++pedidoR;
    $("px-nome").textContent = l.nome;
    O().retrato().then(function (r) {
      if (meu !== pedidoR || !lugar()) return;
      var reg = l.tipo === "bairro" && O().regionalDe(l.nome);
      $("px-nome-sub").textContent = (l.tipo === "bairro" ? "Bairro" + (reg ? " da regional " + reg : "") : "Regional") + " · " + fmt(r.n) + " lotes";
      var parte = function (v) { return r.n ? v / r.n * 100 : 0; };
      var faixas = [["baixo", "Pouco", "até 1×", r.baixo], ["medio", "Médio", "1× a 2×", r.medio], ["alto", "Muito", "mais de 2×", r.alto]];
      var cel = function (c, v, n, t, nv) { return '<button type="button" data-so-c="' + c + '" data-so-v="' + v + '"' + (n ? "" : " disabled") + "><b>" + fmt(n) + "</b><span>" + t + "</span>" + (nv ? "<small>" + fmt(nv) + " não verificados</small>" : "") + "</button>"; };
      $("px-retrato").innerHTML = '<p class="k">Quanto a lei deixa construir aqui</p><div class="px-fatias" aria-hidden="true">' +
        faixas.map(function (f) { return '<i class="f-' + f[0] + '" style="flex-grow:' + parte(f[3]).toFixed(3) + '"></i>'; }).join("") + '<i class="f-nv" style="flex-grow:' + parte(r.caNv).toFixed(3) + '"></i></div><div class="px-faixas">' +
        faixas.map(function (f) { return '<button type="button" data-so-c="c" data-so-v="' + f[0] + '"' + (f[3] ? "" : " disabled") + '><i class="f-' + f[0] + '"></i><b>' + pct(parte(f[3])) + "</b><span>" + f[1] + " <small>" + f[2] + "</small></span></button>"; }).join("") + "</div>" +
        (r.caNv ? '<p class="px-nv">' + pct(parte(r.caNv)) + " não verificado</p>" : "") +
        '<p class="k">No lugar</p><div class="px-quatro">' + cel("pt", "sim", r.pt, "protegidos pelo patrimônio", r.ptNv) + cel("rs", "sim", r.rs, "com risco mapeado", r.rsNv) +
        cel("a", "1000-", r.grande, "terrenos acima de 1.000 m²") + cel("ce", "sim", r.ce, "em centralidade local") + "</div>";
      $("px-retrato").hidden = vazio === "lugar";
    });
  }
  $("px-retrato").addEventListener("click", function (e) {
    var x = e.target.closest("[data-so-c]"); if (!x) return; e.stopPropagation();
    O().so(x.dataset.soC, x.dataset.soV); setTimeout(function () { cx.querySelector(".px-perg").scrollIntoView({ behavior: "smooth", block: "start" }); }, 200);
  });

  /* ---------- o lote ---------- */
  function mostrarLote(l, i) {
    var k = O().quadrados()[l.quad], d = { i: i, lat: l.lat, lon: l.lon, quadra: k[0] + "_" + k[1] };
    var novo = !lote || lote.i !== i;
    lote = d; vazio = null; sobre = false; chaveLugar = chave();
    if (novo) {
      var el = $("px-lote"); el.innerHTML = O().htmlLote(l);
      enfeitarLote(el);
      O().contornos(l.quad).then(function (c) { if (lote && lote.i === i) el.querySelector(".px-des").innerHTML = O().desenho(c[i]); }, function () { if (lote && lote.i === i) el.querySelector(".px-des").innerHTML = O().desenho(null); });
      O().lote(d);
      painel.dataset.alvo = painel.dataset.alvo === "lote" ? "outro" : painel.dataset.alvo;
      b.classList.remove("v6-fechado");
    }
    arrumar();
  }
  /* as três portas da ficha ficam sempre à vista, no pé do painel */
  function enfeitarLote(el) {
    var nav = el.querySelector(".px-portas"), k = nav && nav.previousElementSibling; if (!nav) return;
    var cx2 = document.createElement("div"); cx2.className = "px-abrir";
    if (k && k.classList.contains("px-k")) cx2.appendChild(k);
    cx2.appendChild(nav); el.appendChild(cx2);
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
    var pronto = window.OndeVoo && OndeVoo.pronto && OndeVoo.pronto();
    restaurando = !pronto;   // mapa ainda voando para o bairro: ao pousar ele soltaria o lote recém-aberto
    O().linha(d.i).then(function (l) { mostrarLote(l, d.i); if (!pronto) esperarMapa(d); });
    if (pronto) OndeVoo.verLote(d);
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
      esperarMapa(d);
    });
  }
  function esperarMapa(d) {
    var t0 = Date.now();
    (function esperar() {
      if (!restaurando || !lote || lote.i !== d.i) return;
      if (window.OndeVoo && OndeVoo.pronto && OndeVoo.pronto()) { OndeVoo.verLote(d); restaurando = false; return; }
      if (Date.now() - t0 < 30000) setTimeout(esperar, 400); else restaurando = false;
    })();
  }

  /* ---------- voltar ---------- */
  function recuar() {
    var l = lugar();
    if (sobre) { sobre = false; return arrumar(); }
    if (lote) return fecharLote();
    if (l) O().lugar(l.tipo === "bairro" ? O().regionalDe(l.nome) : null);
  }
  var aCidade = false;   // quem chegou por um link de bairro não tem a cidade no histórico: o começo do passeio é o bairro
  function irPara(p) {
    restaurando = false;
    if (p === "lugar" && !lugar()) { sobre = false; if (lote) fecharLote(); vazio = "lugar"; return arrumar(); }
    if (p === "lote" && !lote) { sobre = false; vazio = "lote"; return arrumar(); }
    vazio = null;
    if (p === "lote") { sobre = false; return arrumar(); }
    if (p === "lugar") { if (sobre) sobre = false; if (lote) { if (lugar()) return voltarPasso(); fecharLote(); } return arrumar(); }
    sobre = false;
    if (nivel() > 1 && history.state && history.state.prof) { aCidade = true; return history.go(-history.state.prof);   } // volta ao começo do passeio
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
    if (aCidade) { aCidade = false; restaurando = false; sobre = false; O().sem(function () { fecharLote(); if (lugar()) O().lugar(null); }); return arrumar(); }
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
  ["prancha", "px-amostra"].forEach(function (id) { $(id).addEventListener("click", function (e) {
    var x = e.target.closest(".px-lin"); if (!x) return;
    pedirLote({ i: +x.dataset.i, quadra: x.dataset.quadra, lat: +x.dataset.lat, lon: +x.dataset.lon });
  }); });

  /* ---------- menus: os filtros abrem nas palavras da frase ---------- */
  var aberto = null;
  function ligar(x) { x.setAttribute("aria-haspopup", "true"); x.setAttribute("aria-expanded", "false"); x.setAttribute("aria-controls", "fr-m-" + x.dataset.m); }
  cx.querySelectorAll("[data-m]").forEach(ligar);
  function fechar(foco) {
    if (!aberto) return;
    var a = aberto; aberto = null;
    b.classList.remove("px-folha"); a.m.classList.remove("aberto"); a.bt.setAttribute("aria-expanded", "false"); a.bt.classList.remove("em-uso");
    setTimeout(function () { if (!aberto || aberto.m !== a.m) a.m.hidden = true; }, 200);
    if (foco) { var alvo = a.bt.isConnected && a.bt.offsetParent ? a.bt : cx.querySelector('.fr-p[data-m="' + a.k + '"]') || $("px-filtros"); alvo.focus({ preventScroll: true }); }
  }
  function abrir(bt) {
    var m = $("fr-m-" + bt.dataset.m); if (!m) return;
    if (aberto && aberto.bt === bt) return fechar();
    fechar();
    m.hidden = false; if (innerWidth <= 780) b.classList.add("px-folha"); bt.setAttribute("aria-expanded", "true"); bt.classList.add("em-uso");
    var c = cx.getBoundingClientRect(), r = bt.getClientRects(), u = r[r.length - 1], larg = m.offsetWidth;
    m.style.left = Math.max(12, Math.min(u.left - c.left, c.width - larg - 12)) + "px"; m.style.top = (u.bottom - c.top + 8) + "px";
    aberto = { bt: bt, m: m, k: bt.dataset.m };
    requestAnimationFrame(function () { m.classList.add("aberto"); });
    var sel = m.querySelector("button.ativo") || m.querySelector("button, input"); if (sel) sel.focus({ preventScroll: true });
    var sobra = m.getBoundingClientRect().bottom - rolo.getBoundingClientRect().bottom + 12;
    if (sobra > 0 && innerWidth > 780) rolo.scrollBy({ top: sobra, behavior: reduz ? "auto" : "smooth" });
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
  $("bairro").addEventListener("focus", function () { if (innerWidth <= 780) { b.classList.remove("v6-fechado"); b.classList.add("v6-alta"); painel.querySelector(".v6-alca-txt").textContent = "Ver mais mapa ↓"; } });

  /* ---------- a frase e a resposta ---------- */
  function valor(k) { var x = $("fr-m-" + k).querySelector("button.ativo"); return x ? x.dataset.v || "" : ""; }
  /* só entra na frase o que a pessoa escolheu; o resto espera em "Mais filtros" */
  function frase() {
    var arq = O().arqAtual(), l = lugar(), el = $("fr-frase"), antes = {}, usados = TODOS.filter(function (k) { return valor(k); });
    el.querySelectorAll(".fr-p").forEach(function (x) { antes[x.dataset.m] = x.textContent; });
    var p = function (k, t) { return '<button type="button" class="fr-p' + (antes.lugar && antes[k] !== t ? " fr-mudou" : "") + '" data-m="' + k + '">' + esc(t) + "</button>"; };
    var em = l ? (l.tipo === "regional" ? "na regional " + l.nome : "no bairro " + l.nome) : "em toda BH";
    var ch = usados.map(function (k) { return k + valor(k); }).join() + "|" + em;
    if (el.dataset.k !== ch) {
      el.dataset.k = ch;
      var c = valor("c"), z = valor("z"), ped = [];
      if (z) ped.push("em " + p("z", TXT.z[z]));
      MAIS.forEach(function (k) { if (valor(k)) ped.push(p(k, TXT[k][valor(k)])); });
      ped.push(p("lugar", em));
      el.innerHTML = (usados.length ? "Lotes " : "Todos os lotes ") + (c ? "onde a lei deixa construir " + p("c", TXT.c[c]) + (ped.length > 1 ? ", " : " ") : "") + ped.join(", ") + ".";
      el.querySelectorAll(".fr-p").forEach(ligar);
    }
    cx.querySelectorAll(".fr-add").forEach(function (x) { x.hidden = usados.indexOf(x.dataset.m) >= 0; });
    cx.querySelector(".fr-mais").hidden = !!arq || usados.length === TODOS.length;
  }
  function filtros(abrir) {
    $("px-ajustar").classList.toggle("aberto", abrir); $("px-filtros").setAttribute("aria-expanded", abrir);
  }
  $("px-filtros").addEventListener("click", function () { filtros(!$("px-ajustar").classList.contains("aberto")); });

  /* pergunta nova com um bairro aberto: o mapa fica no bairro (onde.js manda a câmera para a cidade antes de saber o lugar) */
  document.addEventListener("click", function (e) {
    var q = e.target.closest && e.target.closest("#prontas button"), v = window.OndeVoo;
    if (!q || !v || !v.cidade || q.dataset.compara || !lugar()) return;
    var orig = v.cidade; v.cidade = function () {}; setTimeout(function () { v.cidade = orig; }, 0);
  }, true);

  $("prontas").addEventListener("click", function (e) { var q = e.target.closest("button"); if (q && innerWidth <= 780) q.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); });

  /* nenhum lote: dizer qual condição tirar, com um toque */
  function nada(m, l) {
    var el = $("px-nada"); el.hidden = !!m.total; if (m.total) return;
    var us = O().arqAtual() ? [] : TODOS.filter(function (k) { return valor(k); });
    el.innerHTML = "<p>" + (us.length ? "Nenhum lote responde assim. Tire uma parte:" : "Nenhum lote responde.") + "</p>" +
      us.map(function (k) { return '<button type="button" class="fr-add" data-tira="' + k + '">× ' + esc((k === "c" ? "construir " : "") + TXT[k][valor(k)]) + "</button>"; }).join("") +
      (l ? '<button type="button" class="fr-add" data-tira="lugar">Ver em toda BH</button>' : "") +
      (!O().arqAtual() && valor("ce") ? '<p class="px-nota-ce">Esta conta usa só as centralidades locais mapeadas pela Prefeitura' + (l ? " e nenhum lote daqui está numa delas com o resto da pergunta" : "") + ". Não quer dizer que não haja comércio.</p>" : "");
  }
  $("px-nada").addEventListener("click", function (e) {
    var x = e.target.closest("[data-tira]"); if (!x) return; e.stopPropagation();
    if (x.dataset.tira === "lugar") return O().lugar(null);
    $("fr-m-" + x.dataset.tira).querySelector('button[data-v=""]').click();
  });

  /* ---------- busca do bairro: sugestões na linguagem do site ---------- */
  var campo = $("bairro"), sug = $("px-sug"), iSug = -1, NB = null, sem = function (t) { return (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); };
  campo.removeAttribute("list");
  campo.setAttribute("role", "combobox"); campo.setAttribute("aria-controls", "px-sug"); campo.setAttribute("aria-expanded", "false");
  function nomes() {
    if (!NB && O()) NB = O().regNomes.filter(function (x) { return x !== "Hipercentro"; }).map(function (x) { return { n: x, s: sem(x), reg: true }; })
      .concat(O().meta.dicts.bairros.map(function (x) { return { n: x, s: sem(x) }; }));
    return NB || [];
  }
  function sugerir() {
    var t = sem(campo.value), at = lugar(); iSug = -1;
    if (!t || !O() || document.activeElement !== campo || (at && sem(at.nome) === t)) return calar();
    var ach = nomes().filter(function (x) { return x.s.indexOf(t) >= 0; }).map(function (x) { return [x.s === t ? 0 : x.s.indexOf(t) === 0 ? 1 : x.s.indexOf(" " + t) >= 0 ? 2 : 3, x]; });
    ach.sort(function (p, q) { return p[0] - q[0] || p[1].n.localeCompare(q[1].n, "pt-BR"); });
    sug.innerHTML = ach.slice(0, 6).map(function (y, i) {
      var x = y[1], reg = x.reg ? null : O().regionalDe(x.n), p = x.s.indexOf(t), corpo = x.s.length === x.n.length ? esc(x.n.slice(0, p)) + "<mark>" + esc(x.n.slice(p, p + t.length)) + "</mark>" + esc(x.n.slice(p + t.length)) : esc(x.n);
      return '<li role="option" id="px-sug-' + i + '"><button type="button" tabindex="-1" ' + (x.reg ? "data-reg" : "data-bairro") + '="' + esc(x.n) + '"><span>' + corpo + "</span><small>" + (x.reg ? "regional" : esc(reg || "bairro")) + "</small></button></li>";
    }).join("") || '<li class="px-sug-nada">Nenhum bairro com esse nome</li>';
    sug.hidden = false; campo.setAttribute("aria-expanded", "true");
  }
  function calar() { sug.hidden = true; iSug = -1; campo.setAttribute("aria-expanded", "false"); campo.removeAttribute("aria-activedescendant"); }
  function marcar(i) {
    var l = sug.querySelectorAll("li[role=option]"); if (!l.length) return;
    iSug = (i + l.length) % l.length;
    l.forEach(function (x, k) { x.setAttribute("aria-selected", k === iSug); });
    campo.setAttribute("aria-activedescendant", "px-sug-" + iSug);
  }
  // digitar só sugere; quem escolhe é a pessoa (antes, "Serra" já voava antes de terminar "Serra do Curral")
  window.addEventListener("input", function (e) { if (e.target !== campo) return; e.stopImmediatePropagation(); sugerir(); }, true);
  window.addEventListener("change", function (e) { if (e.target === campo) e.stopImmediatePropagation(); }, true);
  window.addEventListener("keydown", function (e) {
    if (e.target !== campo) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!sug.hidden) { e.preventDefault(); marcar(iSug + (e.key === "ArrowDown" ? 1 : iSug < 0 ? 0 : -1)); } }
    else if (e.key === "Escape" && !sug.hidden) { e.stopImmediatePropagation(); calar(); }
    else if (e.key === "Enter") {
      e.preventDefault(); e.stopImmediatePropagation();
      var x = sug.hidden ? null : sug.querySelectorAll("li[role=option] button")[Math.max(0, iSug)];
      if (x) { x.click(); campo.blur(); }
    }
  }, true);
  campo.addEventListener("focus", function () { campo.select(); sugerir(); });
  campo.addEventListener("blur", function () { setTimeout(function () { if (document.activeElement === campo) return; calar(); var l = lugar(); campo.value = l ? l.nome : ""; if (b.classList.contains("v6-alta")) { b.classList.remove("v6-alta"); painel.querySelector(".v6-alca-txt").textContent = "Ver tudo ↑"; } }, 180); });
  sug.addEventListener("mousedown", function (e) { e.preventDefault(); });   // o campo só perde o foco depois do clique
  sug.addEventListener("click", function (e) { if (e.target.closest("button")) { calar(); setTimeout(function () { campo.blur(); }, 0); } });

  /* ---------- lista de lotes: a forma do terreno e o número que importa ---------- */
  function vestirLotes() {
    var u = O() && O().ultima(); if (!u) return;
    var por = {}, porArea = !!document.querySelector('.ordem button.ativo[data-ord="area"]'), l = lugar(), noBairro = l && l.tipo === "bairro";
    Object.keys(u.listas).forEach(function (k) { (u.listas[k] || []).forEach(function (x) { por[x.i] = x; }); });
    painel.querySelectorAll("#prancha .px-lin:not(.vestida), #px-amostra .px-lin:not(.vestida)").forEach(function (bt) {
      var x = por[bt.dataset.i], tx = bt.querySelector("span"), t1 = bt.querySelector("b"), t2 = bt.querySelector("small"); if (!x || !tx || !t1 || !t2) return;
      bt.classList.add("vestida");
      var ca = x.caMax == null ? "" : "até " + x.caMax.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "× o terreno", ar = x.area == null || x.area < 0 ? "" : fmt(Math.round(x.area)) + " m²";
      if (ca && ar && !O().arqAtual()) { t1.textContent = porArea ? ar : ca; t2.textContent = (porArea ? ca : ar) + (noBairro || !x.bairro ? "" : " · " + x.bairro); }
      var d = document.createElement("i"); d.className = "px-mini"; d.setAttribute("aria-hidden", "true"); bt.insertBefore(d, bt.firstChild);
      O().contornos(x.quad).then(function (c) { if (c[x.i]) { d.innerHTML = O().desenho(c[x.i]); d.classList.add("tem"); } }, function () {});
    });
  }
  new MutationObserver(vestirLotes).observe($("prancha"), { childList: true });

  $("px-maisb").addEventListener("click", function () { $("px-bairros").classList.add("tudo"); this.hidden = true; });

  /* ---------- carregando e erro ---------- */
  painel.classList.add("px-espera");
  new MutationObserver(function () {
    var t = $("resumo").textContent, p = /(\d+)%/.exec(t);
    if (p) $("px-prog").firstElementChild.style.transform = "scaleX(" + p[1] / 100 + ")";
    if (/^N\u00e3o consegui/.test(t)) { painel.classList.add("px-erro"); $("px-denovo").hidden = false; }
  }).observe($("resumo"), { childList: true, characterData: true, subtree: true });
  $("px-denovo").addEventListener("click", function () { location.reload(); });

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
    if (painel.classList.contains("px-espera")) { painel.classList.remove("px-espera"); if (document.activeElement === campo) sugerir(); }
    if (chave() !== chaveLugar && !restaurando) { chaveLugar = chave(); if (lote) { lote = null; O().lote(null); } sobre = false; }
    frase();
    var l = lugar(), ref = !$("origem").hidden, f = m.total / (m.base || 1) * 100, semF = O().semFiltro(), soN = ref || semF;
    contar(m.total);
    $("fr-de").textContent = (m.total === 1 ? "lote" : "lotes") + ", " + pct(f) + " dos " + fmt(m.base) + (l ? (l.tipo === "regional" ? " da regional" : " do bairro") : " de BH");
    if (semF) $("fr-de").textContent = (m.total === 1 ? "lote " : "lotes ") + (l ? (l.tipo === "regional" ? "na regional" : "no bairro") : "em BH") + ", sem filtro";
    $("fr-rt").textContent = semF ? "Lotes por regional" : "Por regional";
    painel.querySelector(".px-regioes .k").textContent = semF ? "Regionais · lotes" : "Regionais · parte dos lotes que responde à pergunta";
    nada(m, l);
    $("px-ex").hidden = !m.total; $("px-bairros").classList.toggle("sem", !m.total);
    /* vindo da ficha, a conta é só entre os parecidos: porcentagem daria sempre 100% e enganaria */
    if (ref) $("fr-de").textContent = "lotes parecidos com o da ficha";
    cx.querySelector(".fr-barra").hidden = soN;
    $("fr-fatia").style.transform = "scaleX(" + Math.max(m.total ? 0.004 : 0, f / 100) + ")";
    var medida = soN ? rc.por : rc.pct, nomes = O().regNomes.filter(function (x) { return x !== "Hipercentro"; }), max = Math.max.apply(null, medida.concat([0.0001])), ul = $("fr-regs");
    if (!ul.children.length) ul.innerHTML = nomes.map(function (x) { return '<li><button type="button" data-reg="' + x + '"><span>' + x + '</span><i><u></u></i><em class="mono"></em></button></li>'; }).join("");
    var ordem = nomes.map(function (_, j) { return j; }).sort(function (p, q) { return medida[q] - medida[p]; });
    ordem.forEach(function (j, pos) { ul.querySelector('[data-reg="' + nomes[j] + '"]').parentNode.style.setProperty("--pos", pos); });
    nomes.forEach(function (x, j) {
      var bt = ul.querySelector('[data-reg="' + x + '"]');
      bt.querySelector("u").style.transform = "scaleX(" + (medida[j] / max).toFixed(4) + ")"; bt.querySelector("em").textContent = soN ? fmt(rc.por[j]) : pct(rc.pct[j]);
      bt.title = fmt(rc.por[j]) + (semF ? " lotes" : ref ? " lotes parecidos" : " lotes (" + pct(rc.pct[j]) + " dos lotes da regional)");
    });
    var cmp = $("px-compara"), jp = nomes.indexOf("Pampulha"), jc = nomes.indexOf("Centro-Sul");
    cmp.hidden = !(O().compara() && !l);
    cmp.innerHTML = [["Centro-Sul", jc], ["Pampulha", jp]].map(function (x) { return '<button type="button" data-reg="' + x[0] + '"><b>' + pct(rc.pct[x[1]]) + "</b><span>dos lotes da " + x[0] + "</span></button>"; }).join("");
    var nb = O().meta.dicts.bairros, todos = m.bairros;
    $("fr-bt").textContent = "Bairros com mais lotes" + (m.nBairros > 1 && !semF ? " · " + m.nBairros + " com algum" : "");
    var mx = todos.length ? todos[0][1] : 1;
    $("fr-bairros").innerHTML = todos.map(function (x) {
      var nome = x[0] < nb.length ? nb[x[0]] : null, meio = "<i><u style=\"transform:scaleX(" + (x[1] / mx).toFixed(4) + ")\"></u></i><em class=\"mono\">" + fmt(x[1]) + "</em>";
      return "<li>" + (nome ? '<button type="button" data-bairro="' + esc(nome) + '" title="' + esc(nome) + '"><span>' + esc(nome) + "</span>" + meio + "</button>" : '<div><span>Bairro não verificado</span>' + meio + "</div>") + "</li>";
    }).join("");
    $("px-maisb").hidden = todos.length <= 6 || $("px-bairros").classList.contains("tudo");
    vestirLotes();
    var rg = $("px-regras");
    rg.innerHTML = nomes.map(function (x, j) { return '<button type="button" data-reg="' + x + '"><span>' + x + "</span><b>" + (soN ? fmt(rc.por[j]) : pct(rc.pct[j])) + "</b></button>"; }).join("");
    if (lote) { var li = lote.i; O().linha(li).then(function (x) {   // o filtro mudou com o lote aberto: o selo acompanha
      var o = $("px-lote").querySelector(".px-olho"), s = o && o.querySelector(".px-fora"); if (!lote || lote.i !== li || !o) return;
      if (!x.fora && s) s.remove(); else if (x.fora && !s) o.insertAdjacentHTML("beforeend", '<b class="px-fora">Fora do filtro ativo</b>');
    }); }
    if (painel.dataset.passo === "semlote") amostra();
    if (lugar()) retrato();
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
      sobre = false; vazio = null; fecharLote(); filtros(false);
      if (lugar() && !pedeBairro) setTimeout(function () { cx.querySelector(".px-perg").scrollIntoView({ behavior: "smooth", block: "start" }); }, 250); else rolo.scrollTo({ top: 0, behavior: "smooth" });
      arrumar();
      if (pedeBairro) { if (lugar()) O().lugar(null); setTimeout(function () { $("bairro").focus({ preventScroll: true }); }, 400); }
    }
  };
  /* o mapa pede para o painel aparecer (tocaram numa regional com ele recolhido) */
  window.V6Abas = { ir: function () { sobre = false; b.classList.remove("v6-fechado"); } };
  arrumar();
})();
