/* "Explorar a cidade": a lógica da pergunta (estado, endereço, contagem sobre o total filtrado, exemplos de lotes).
   O que a pessoa vê em três passos (cidade, lugar, lote) é desenhado por onde-frase.js; o mapa é de onde-voo.js. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  // o motor leva o mesmo ?v= desta página: sem isso o navegador pode usar por um dia o motor antigo com a página nova
  var eu = document.currentScript && document.currentScript.src || "", w = new Worker("/static/onde-worker.js" + (eu.indexOf("?") > 0 ? eu.slice(eu.indexOf("?")) : ""));
  var META = null, req = 0, reqP = 0, pend = {}, ultima = null, mostrados = 6;
  var CAMPOS = ["z", "c", "a", "pt", "ad", "ce", "rs"];
  var S = { z: "", c: "alto", a: "", pt: "", ad: "", ce: "", rs: "", lugar: null, ord: "pot", ref: null, compara: false };
  var ORDENS = ["pot", "area", "m2", "menor"];   // as duas últimas só existem no modo arquiteto
  var REG = [], REG_J = null, NOMES = null;
  var REG_NOMES = ["Barreiro", "Centro-Sul", "Leste", "Nordeste", "Noroeste", "Norte", "Oeste", "Pampulha", "Venda Nova", "Hipercentro"];
  var BAIRRO_REG = {};
  // mesma ordem de OPC no worker (a contagem chega por posição)
  var OPC = { z: ["", "pref", "mod", "pres", "cent", "social"], c: ["", "baixo", "medio", "alto"], a: ["", "0-360", "360-1000", "1000-"], pt: ["", "sim"], ad: ["", "sim"], ce: ["", "sim"], rs: ["", "sim"] };
  var toque = !matchMedia("(hover: hover)").matches;
  var n0 = function (x) { return x == null ? "não verificado" : Math.round(x).toLocaleString("pt-BR"); };
  var m2 = function (x) { return x == null || x < 0 ? "não verificado" : Math.round(x).toLocaleString("pt-BR") + " m²"; };
  var norm = function (t) { return (t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(); };
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  /* ---------- URL: #p=&o=&a=&r=&m=&b=&ord=&ref=lat,lon ---------- */
  function lerHash() {
    var h;
    if (location.hash.length < 2) {   // link com ?b=Lourdes (sem #): também abre no bairro
      var qb = new URLSearchParams(location.search).get("b"); if (qb) S._b = qb;
      return;
    }
    h = new URLSearchParams(location.hash.slice(1));
    // links antigos (#p=&o=) caem na pergunta padrão; só vale o que a página conhece
    if (CAMPOS.some(function (k) { return h.has(k); })) CAMPOS.forEach(function (k) { S[k] = h.get(k) || ""; });
    CAMPOS.forEach(function (k) { if (OPC[k].indexOf(S[k]) < 0) S[k] = ""; });
    S.ord = ORDENS.indexOf(h.get("ord")) > 0 ? h.get("ord") : "pot";
    S._b = h.get("b") || "";
    var lt = (h.get("lt") || "").split(",");
    S.lote = lt.length === 4 ? { i: +lt[0], lat: +lt[1], lon: +lt[2], quadra: lt[3] } : null;
    try { var aq = JSON.parse(h.get("arq") || "null"); S.arq = aq && typeof aq === "object" && !Array.isArray(aq) ? aq : null; } catch (e) { S.arq = null; }
    var rf = h.get("ref"); if (rf) { if (!CAMPOS.some(function (k) { return h.has(k); })) S.c = ""; var pz = rf.split(","); S._ref = { lat: +pz[0], lon: +pz[1], z: h.get("zr") || null, ar: +h.get("ar") || null }; }
  }
  var travado = false;   // recuando: atualiza o endereço sem criar passo novo no histórico
  function gravarHash() {
    var h = new URLSearchParams();
    CAMPOS.forEach(function (k) { if (S[k]) h.set(k, S[k]); });
    if (!S.c) h.set("c", "");
    if (S.lugar) h.set("b", S.lugar.rotulo);
    if (S.ord !== "pot") h.set("ord", S.ord);
    if (S.arq) h.set("arq", JSON.stringify(S.arq));
    if (S.ref) { h.set("ref", S.ref.lat.toFixed(6) + "," + S.ref.lon.toFixed(6)); if (S.ref.z) h.set("zr", S.ref.z); if (S.ref.ar) h.set("ar", S.ref.ar); }
    if (S.lote) h.set("lt", [S.lote.i, S.lote.lat.toFixed(6), S.lote.lon.toFixed(6), S.lote.quadra].join(","));
    var nivel = S.lote ? 3 : S.lugar ? (S.lugar.tipo === "regional" ? 1.5 : 2) : 1, st = history.state;
    var prof = st && st.prof || 0;   // quantos passos deste passeio há atrás no histórico
    if (!travado && st && st.nivel && nivel > st.nivel) (window.gabPush || history.pushState.bind(history))({ nivel: nivel, prof: prof + 1, lugar: S.lugar && S.lugar.rotulo }, "", "#" + h.toString());
    else (window.gabReplace || history.replaceState.bind(history))({ nivel: nivel, prof: prof, lugar: S.lugar && S.lugar.rotulo }, "", "#" + h.toString());
  }

  /* ---------- lugar ---------- */
  function acharLugar(t, bairro) {   // "bairro": veio de um lugar que só fala de bairro (há um bairro "Oeste" e uma regional "Oeste")
    var n = norm(t).replace(/^regional\s+/, "").replace(/\s*\(regional\)$/, "");
    if (!n) return null;
    if (!(bairro && NOMES.indexOf(n) >= 0)) for (var j = 0; j < REG.length; j++) if (REG[j].n === n) return { tipo: "regional", nome: REG[j].nome, lista: REG[j].lista, rotulo: "Regional " + REG[j].nome, j: j };
    var k = NOMES.indexOf(n);
    if (k >= 0) return { tipo: "bairro", nome: META.dicts.bairros[k], lista: [k], rotulo: META.dicts.bairros[k], k: k };
    return false;
  }
  function parecidos(t) {
    var n = norm(t), out = [];
    META.dicts.bairros.forEach(function (b, k) { if (NOMES[k].indexOf(n) >= 0) out.push(b); });
    return out.slice(0, 6);
  }
  function usarLugar(l) {
    S.lugar = l || null;
    $("bairro").value = l && l.tipo === "bairro" ? l.nome : "";
    perguntar();
  }

  /* ---------- pergunta ---------- */
  function perguntar() {
    if (!META || !NOMES) return;
    if (!S.arq && ORDENS.indexOf(S.ord) > 1) S.ord = "pot";
    document.dispatchEvent(new Event("onde:arq"));   // o formulário do modo arquiteto acompanha
    gravarHash(); marcarBotoes(); resumo();
    document.body.classList.add("onde-pensando");
    reqP = ++req;
    var q = {}; CAMPOS.forEach(function (k) { q[k] = S.arq ? "" : S[k]; });
    if (S.arq) q.arq = S.arq;
    if (S.lugar) q.bairros = S.lugar.lista;
    if (S.ref) q.ref = S.ref.q;
    w.postMessage({ t: "perguntar", req: reqP, q: q });
  }
  function rotuloDe(c, v) {
    var b = document.querySelector('.q[data-c="' + c + '"] button[data-v="' + v + '"]');
    return b ? b.firstChild.textContent.trim() : v;
  }
  // a pergunta em palavras (usada no topo da ficha e na frase-resumo)
  var DESC = {
    z: { pref: "ficam onde a lei quer mais gente (OP)", mod: "ficam onde a lei segura o crescimento (OM)", pres: "ficam em área verde a preservar (PA)", cent: "ficam numa centralidade regional (CR)", social: "ficam em vila ou conjunto de interesse social (ZEIS, AEIS)" },
    c: { baixo: "permitem construir até 1× a área do terreno", medio: "permitem construir de 1× a 2× a área do terreno", alto: "permitem construir mais de 2× a área do terreno" },
    a: { "0-360": "têm até 360 m²", "360-1000": "têm de 360 a 1.000 m²", "1000-": "têm mais de 1.000 m²" },
    pt: { sim: "são protegidos pelo patrimônio" }, ad: { sim: "estão em área com regra especial (ADE)" },
    ce: { sim: "tocam uma centralidade local" }, rs: { sim: "têm risco mapeado de inundação ou escorregamento" }
  };
  function partes() { return ["pt", "rs", "ad", "a", "c", "z", "ce"].map(function (k) { return S[k] ? DESC[k][S[k]] : ""; }).filter(Boolean); }
  function eJunta(p) { return p.length < 2 ? p.join("") : p.slice(0, -1).join(", ") + " e " + p[p.length - 1]; }
  function lugarTxt() { return S.lugar ? (S.lugar.tipo === "regional" ? "na regional " + S.lugar.nome : "em " + S.lugar.nome) : "em toda BH"; }
  function lugarCap() { var t = lugarTxt(); return t.charAt(0).toUpperCase() + t.slice(1); }
  function resumo() {
    if (S.arq) { $("resumo").innerHTML = "Pergunta: <b>" + esc((window.ArqTxt ? ArqTxt(S.arq) : "lotes filtrados") + ", " + lugarTxt()) + "</b>"; return; }
    var p = partes();
    $("resumo").innerHTML = "Pergunta: <b>" + esc(p.length ? "lotes que " + eJunta(p) + ", " + lugarTxt() : "todos os lotes " + lugarTxt()) + "</b>";
  }
  function semFiltro() { return !S.arq && !S.ref && CAMPOS.every(function (k) { return !S[k]; }); }
  function limpar() { CAMPOS.forEach(function (k) { S[k] = ""; }); S.arq = null; S.compara = false; S.ord = "pot"; mostrados = 6; perguntar(); }
  function marcarBotoes() {
    var lp = $("px-limpar"); if (lp) { var nada = !S.arq && CAMPOS.every(function (k) { return !S[k]; }); lp.classList.toggle("some", nada); lp.disabled = nada; }
    Array.prototype.forEach.call(document.querySelectorAll(".q"), function (fs) {
      var c = fs.dataset.c;
      Array.prototype.forEach.call(fs.querySelectorAll("button"), function (b) {
        var on = b.dataset.v === S[c]; b.classList.toggle("ativo", on); b.setAttribute("aria-pressed", on);
      });
    });
    Array.prototype.forEach.call($("ops-lugar").querySelectorAll("button"), function (b) {
      var on = S.lugar ? (S.lugar.tipo === "regional" && b.dataset.r === S.lugar.nome) : b.dataset.r === "";
      b.classList.toggle("ativo", on); b.setAttribute("aria-pressed", on);
    });
    Array.prototype.forEach.call(document.querySelectorAll(".ordem button"), function (b) {
      var on = b.dataset.ord === S.ord; b.classList.toggle("ativo", on); b.setAttribute("aria-selected", on);
    });
    // a pergunta pronta acende sempre que o estado bate com ela (vale também para quem chega por um link da home)
    Array.prototype.forEach.call(document.querySelectorAll("#prontas button"), function (b) {
      var h = new URLSearchParams(b.dataset.q);
      var on = CAMPOS.every(function (k) { return (h.get(k) || "") === S[k]; }) && (h.get("ord") || "pot") === S.ord && !!b.dataset.compara === !!S.compara && !S.ref && !S.arq;
      b.classList.toggle("ativo", on); b.setAttribute("aria-pressed", on);
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".q button");
    if (b) { S[b.closest(".q").dataset.c] = b.dataset.v; S.compara = false; mostrados = 6; perguntar(); return; }
    if (e.target.closest && e.target.closest("#px-limpar")) return limpar();
    var pr = e.target.closest && e.target.closest("#prontas button");
    if (pr) { pronta(pr); return; }
    var r = e.target.closest && e.target.closest("#ops-lugar button, [data-reg]");
    if (r) { var nome = r.dataset.r != null ? r.dataset.r : r.dataset.reg; mostrados = 6; usarLugar(nome ? acharLugar(nome) : null); return; }
    var bb = e.target.closest && e.target.closest("[data-bairro]");
    if (bb) { mostrados = 6; usarLugar(acharLugar(bb.dataset.bairro, true)); return; }
    var o = e.target.closest && e.target.closest(".ordem button");
    if (o) { S.ord = o.dataset.ord; mostrados = 6; gravarHash(); marcarBotoes(); if (ultima) prancha(ultima); return; }
  });
  // pergunta pronta: zera as respostas, aplica as dela e desce até a resposta (ou até o campo do bairro)
  function pronta(pr) {
    if (pr.classList.contains("ativo")) return limpar();   // tocar de novo no filtro aceso tira o filtro
    var h = new URLSearchParams(pr.dataset.q);
    CAMPOS.forEach(function (k) { S[k] = h.get(k) || ""; });
    S.arq = null;   // sem isto, com o modo arquiteto ligado o clique não mudava nada
    S.ord = h.get("ord") || "pot"; S.compara = !!pr.dataset.compara;
    if (S.compara && S.lugar) { S.lugar = null; $("bairro").value = ""; }
    mostrados = 6; perguntar();
    if (window.OndeVoo && !S.lugar) try { OndeVoo.cidade(); } catch (e) {}
    if (window.OndePassos) OndePassos.pronta(pr.dataset.foco === "bairro" && !S.lugar);
  }
  var campoB = $("bairro"), tB = 0;
  function bairroDigitado(final) {
    var t = campoB.value; clearTimeout(tB);
    if (!t.trim()) { if (S.lugar && S.lugar.tipo === "bairro") usarLugar(null); dica(""); return; }
    var l = acharLugar(t, !/^regional\s/i.test(t));
    if (l) { dica(""); S.lugar = l; mostrados = 6; perguntar(); }
    else if (final) {
      var p = parecidos(t);
      dica(p.length ? "Bairros com esse nome: " + p.map(function (b) { return '<button type="button" class="link-btn" data-bairro="' + esc(b) + '">' + esc(b) + "</button>"; }).join(", ") + "." : "Não achei esse bairro na lista da PBH. Apague para perguntar em toda BH.");
    }
  }
  function dica(h) { var d = $("lugar-dica"); d.innerHTML = h || ""; d.hidden = !h; }
  campoB.addEventListener("input", function () { clearTimeout(tB); tB = setTimeout(function () { bairroDigitado(false); }, 300); });
  campoB.addEventListener("change", function () { bairroDigitado(true); });
  campoB.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); campoB.blur(); bairroDigitado(true); } });

  $("copiar").addEventListener("click", function () {
    var b = this; (navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject()).then(function () { b.textContent = "Link copiado"; setTimeout(function () { b.textContent = "Copiar link desta pergunta"; }, 1800); }).catch(function () { b.textContent = "Copie o endereço no alto do navegador"; setTimeout(function () { b.textContent = "Copiar link desta pergunta"; }, 3500); });
  });

  /* ---------- 02 resposta ---------- */
  function contarRegionais(livre, base) {
    var t = 0; for (var k = 0; k < livre.length; k++) t += livre[k];
    var soma = function (arr) { return REG.map(function (r) { var s = 0; r.lista.forEach(function (b) { s += arr[b]; }); return s; }); };
    var por = soma(livre), bs = soma(base);
    return { toda: t, por: por, base: bs, pct: por.map(function (v, j) { return bs[j] ? v / bs[j] * 100 : 0; }) };
  }
  var pct = function (x) { return x.toLocaleString("pt-BR", { maximumFractionDigits: x < 10 ? 1 : 0 }) + "%"; };
  function resposta(m) {
    ultima = m;
    document.body.classList.remove("onde-pensando");
    var rc = contarRegionais(m.livre, m.basePB);
    contagens(m, rc);
    prancha(m);
    if (window.OndePassos) OndePassos.resposta(m, rc);
    if (window.OndeVoo) try { OndeVoo.resposta(m, rc); } catch (e) {}
  }
  // cada opção mostra quantos lotes dá se for escolhida (mantendo as outras respostas)
  function contagens(m, rc) {
    Object.keys(m.cont).forEach(function (c) {
      var bs = document.querySelectorAll('.q[data-c="' + c + '"] button');
      Array.prototype.forEach.call(bs, function (b) { var k = OPC[c].indexOf(b.dataset.v); if (k >= 0) pôrN(b, m.cont[c][k]); });
    });
    var bl = $("ops-lugar").querySelectorAll("button");
    Array.prototype.forEach.call(bl, function (b) {
      if (b.dataset.r === "") pôrN(b, rc.toda);
      else { var j = REG.findIndex(function (r) { return r.nome === b.dataset.r; }); pôrN(b, j >= 0 ? rc.por[j] : 0); }
    });
  }
  function pôrN(b, n) {
    var e = b.querySelector("em.n"); if (!e) { e = document.createElement("em"); e.className = "n mono"; b.appendChild(e); }
    e.textContent = n.toLocaleString("pt-BR"); b.classList.toggle("zero", !n);
  }

  /* ---------- 04 prancha: os lotes desenhados na mesma escala ---------- */
  var QUADS = {};   // E_N -> Promise<{linha: path em dm}>
  function chaveQ(k) { var q = META.contornos.quadrados[k]; return q[0] + "_" + q[1]; }
  function contornos(k) {
    var ch = chaveQ(k);
    if (!QUADS[ch]) QUADS[ch] = fetch("/busca/c/" + ch + ".bin?v=" + encodeURIComponent(META.gerado)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(ler).catch(function (e) { delete QUADS[ch]; throw e; });   // falhou: a próxima tentativa pede de novo
    return QUADS[ch];
  }
  function ler(buf) {
    var dv = new DataView(buf), o = 4, n = dv.getUint32(0, true), out = {};
    for (var a = 0; a < n; a++) {
      var li = dv.getUint32(o, true); o += 4;
      var na = dv.getUint16(o, true); o += 2; var aneis = [];
      for (var r = 0; r < na; r++) {
        var np = dv.getUint16(o, true); o += 2; var pts = [];
        for (var p = 0; p < np; p++) { pts.push([dv.getInt16(o, true), dv.getInt16(o + 2, true)]); o += 4; }
        aneis.push(pts);
      }
      out[li] = aneis;
    }
    return out;
  }
  // exemplos espalhados pela cidade: um lote por bairro de cada vez (sem isso, a lista vira "só o Centro")
  function lista(m) {
    var l = m.listas[S.ord]; if (!l || !l.length) l = m.listas.pot;
    if (l._mix) return l._mix;
    var por = {}, ordem = [];
    l.forEach(function (x) { var b = x.bairro || "?"; if (!por[b]) { por[b] = []; ordem.push(b); } por[b].push(x); });
    var out = [];
    for (var r = 0; out.length < l.length; r++) ordem.forEach(function (b) { if (por[b][r]) out.push(por[b][r]); });
    l._mix = out; return out;
  }
  function prancha(m) {
    var todos = lista(m), ls = todos.slice(0, mostrados), el = $("prancha");
    $("mais").hidden = todos.length <= mostrados;
    $("prancha-nota").textContent = "Exemplos tirados da resposta, não um ranking: a conta acima vale para todos os " + n0(m.total) + " lotes." + (m.soGlebas ? " Aqui entram também áreas muito grandes, de equipamento ou de preservação, porque a resposta só tem delas." : m.glebas ? " " + n0(m.glebas) + " lotes com mais de 1 hectare ou em área de grande equipamento ou de preservação ficam fora dos exemplos (continuam acesos no mapa)." : "");
    el.innerHTML = ls.map(linhaLote).join("") || '<li class="px-vazio">Nenhum lote para mostrar.</li>';
  }
  // uma linha por lote: tamanho, quanto se constrói e o total em m². A seta abre no mapa; "Ficha" vai direto para a página do lote
  function linhaLote(l) {
    var r = (l.restr || []).join(" · "), marca = /tombado/i.test(r) ? "tombado" : /IEPHA|IPHAN|municipal/i.test(r) ? "patrimônio" : /escorregamento|inunda/i.test(r) ? "risco" : "";
    var bairro = l.bairro || "Bairro não verificado";
    return '<li class="px-item"><button type="button" class="px-lin" data-i="' + l.i + '" data-quadra="' + chaveQ(l.quad) + '" data-lat="' + l.lat.toFixed(6) + '" data-lon="' + l.lon.toFixed(6) + '">' +
      "<span><b>" + esc(bairro) + (S.arq && l.zona ? " <i>" + esc(l.zona) + "</i>" : "") + "</b><small>" + m2(l.area) + " de terreno, " + (l.caMax == null ? "quanto se constrói: Não verificado" : "até " + num(l.caMax) + "×" + (l.potMax != null ? " = " + m2(l.potMax) : "")) + "</small></span>" +
      (S.ord === "m2" && l.potMax != null ? '<em class="px-tot">' + m2(l.potMax) + "</em>" : marca ? "<em>" + marca + "</em>" : "") + '</button><a class="px-ficha" href="' + linkFicha(l) + '#lei" data-ga="explorar_ficha_lista" aria-label="Abrir a ficha deste lote em ' + esc(bairro) + '">Ficha</a></li>';
  }
  function caixa(aneis) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    aneis.forEach(function (a) { a.forEach(function (p) { if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1]; }); });
    return b;
  }
  // o desenho do lote, em escala (no passo do lote)
  function desenho(f) {
    var svg = '<svg viewBox="0 0 200 200" class="lote-svg" role="img" aria-label="Contorno do lote, norte para cima">';
    if (!f) return svg + '<text x="100" y="104" text-anchor="middle" class="lote-sem">desenho não verificado</text></svg>';
    var b = caixa(f), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, e = 160 / (Math.max(b[2] - b[0], b[3] - b[1]) || 1);
    var d = f.map(function (a) { return a.map(function (p, i) { return (i ? "L" : "M") + (100 + (p[0] - cx) * e).toFixed(1) + " " + (96 - (p[1] - cy) * e).toFixed(1); }).join("") + "Z"; }).join("");
    var barra = [5, 10, 20, 50, 100, 200, 500].filter(function (x) { return x * 10 * e <= 90; }).pop() || 5;   // m (contornos em dm)
    var bw = (barra * 10 * e).toFixed(1);
    return svg + '<path class="lote-f" d="' + d + '"/><path class="lote-escala" d="M8 188V192H' + (8 + +bw) + 'V188"/><text class="lote-escala-t" x="' + (12 + +bw) + '" y="192">' + barra + " m · norte para cima</text></svg>";
  }
  var nv = "Não verificado";
  var num = function (x) { return x.toLocaleString("pt-BR", { maximumFractionDigits: 1 }); };
  // o lote em uma frase de leigo: o múltiplo do terreno, nunca "andares" (a altura depende de regras que este índice não tem)
  function fraseLote(l) {
    if (l.caMax == null) return "Quanto se pode construir aqui: Não verificado." + (l.caRegra === 5 ? " Em Aeis-1 o coeficiente vale sobre a área bruta, e não sobre o lote." : "") + avisoLote(l);
    var conta = "<b>" + num(l.caMax) + "×</b> a área do terreno" + (l.potMax != null ? ": cerca de " + m2(l.potMax) + " somando os andares" : "") + ".", av = avisoLote(l);
    // com tombamento ou risco, o número do zoneamento sozinho engana: a frase muda e o aviso vem logo abaixo
    return (av ? "O zoneamento permitiria até " : "Pode construir até ") + conta + notaCa(l) + av;
  }
  // CR e OM-4 não têm CAmax: dizer qual número da lei está na tela (ver busca-worker.js)
  function notaCa(l) {
    var t = { 1: "Em centralidade regional vale o CA de centralidade (CAcent).", 2: "Lote em área de centralidade: vale o CAcent.", 3: "Em OM-4, fora de centralidade, não há máximo acima do básico.",
      4: "Em Agee, passar do básico só é admitido em terreno com mais de 720 m²." }[l.caRegra];
    return t ? " " + t : "";
  }
  function avisoLote(l) {
    var r = (l.restr || []).join(" · "), a = [];
    if (/tombado/i.test(r)) a.push("<b>Bem tombado.</b> Obra ou demolição aqui depende do órgão de patrimônio, e pode não ser permitida.");
    else if (/IEPHA|IPHAN|municipal/i.test(r)) a.push("<b>Área de proteção do patrimônio.</b> O projeto precisa passar pelo órgão responsável.");
    if (/escorregamento|inunda/i.test(r)) a.push("<b>Risco mapeado</b> pela Prefeitura: " + esc((l.restr || []).filter(function (x) { return /escorregamento|inunda/i.test(x); }).join(", ").toLowerCase()) + ".");
    if (l.caMax != null && (l.ades || []).indexOf("ADE Bacia da Pampulha") >= 0) a.push("<b>ADE Bacia da Pampulha:</b> nos setores 1 e 2 o limite é menor. A ficha diz se o setor deste lote está mapeado.");
    if (l.restrNV) a.push("<b>Patrimônio e risco: não verificado</b> neste lote.");
    return a.length ? '<span class="lote-aviso">' + a.join("<br>") + "</span>" : "";
  }
  var ZPLANA = [[/^OP-/, "a lei quer mais gente"], [/^OM-/, "a lei segura o crescimento"], [/^PA-/, "verde a preservar"], [/^CR$/, "centralidade regional"], [/^(ZEIS|AEIS)/, "interesse social"], [/^AGE/, "grande equipamento"]];
  // a linha do estudante: o termo técnico, com o que ele quer dizer
  function tecnico(l) {
    if (l.caMax == null) return "";
    var t = (l.caRegra === 1 || l.caRegra === 2 ? "CAcent " : "CA máx. ") + num(l.caMax) + (l.caBas != null ? " · básico " + num(l.caBas) : "");
    return '<p class="lote-tec mono">' + t + "</p>";
  }
  function zonaTxt(z) {
    if (!z) return nv;
    var pl = ZPLANA.filter(function (x) { return x[0].test(z); })[0];
    return (pl ? pl[1].charAt(0).toUpperCase() + pl[1].slice(1) + " · " : "") + z;
  }
  function hoje(l) {
    if (l.pegada === 0) return "sem edificação na foto aérea de 2015";
    if (l.alt15 != null && l.alt15 > 0) return "edificação de ~" + Math.round(l.alt15) + " m de altura (2015)";
    if (l.construida != null && l.construida > 0) return m2(l.construida) + " construídos no cadastro";
    return nv;
  }
  function regras(l) {
    if (l.restrNV) return nv;
    var r = (l.restr || []).filter(function (x) { return /tombado|IEPHA|IPHAN|municipal|escorregamento|inunda/i.test(x); });
    var t = r.concat(l.ades || []);
    return t.length ? esc(t.join(" · ")) : META.municipal ? "nenhuma mapeada" : "nenhuma nas camadas desta busca (proteção municipal: só na ficha)";
  }
  $("mais").addEventListener("click", function () { mostrados += 12; if (ultima) prancha(ultima); });
  function linkFicha(l) { return "/consulta?lat=" + l.lat.toFixed(6) + "&lon=" + l.lon.toFixed(6); }

  // o passo do lote: o que a lei permite, as três portas da ficha e o resto dos dados
  function htmlLote(l) {
    var reg = l.bairro && BAIRRO_REG[l.bairro] ? BAIRRO_REG[l.bairro] : "";
    // as três portas são as abas da ficha, com os mesmos desenhos e as mesmas palavras
    var ICO = { "": '<path d="M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7"/>', estudar: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>', levar: '<path d="M12 3v12m0 0l-4-4m4 4l4-4M5 20h14"/>' };
    var porta = function (aba, t, s) { return '<a href="' + linkFicha(l) + "#" + (aba || "lei") + '" data-ga="explorar_ficha_' + (aba || "lei") + '"><svg class="aba-ico" viewBox="0 0 24 24" aria-hidden="true">' + ICO[aba] + "</svg><b>" + t + "</b><small>" + s + "</small></a>"; };
    return '<p class="px-olho">Lote em ' + esc(l.bairro || "bairro não verificado") + (reg ? " · " + esc(reg) : "") + (l.fora ? '<b class="px-fora">Fora do filtro ativo</b>' : "") + "</p>" +
      '<p class="lote-frase">' + fraseLote(l) + "</p>" +
      '<p class="px-k">Abrir a ficha deste lote</p><nav class="px-portas" aria-label="Ficha do lote">' + porta("", "A lei", "o que pode") + porta("estudar", "Estudos", "sol e vento") + porta("levar", "Baixar", "3D, CAD, link") + "</nav>" +
      "<dl class='lote-dl'><div><dt>Terreno</dt><dd>" + m2(l.area) + "</dd></div><div><dt>Tipo de área</dt><dd>" + esc(zonaTxt(l.zona)) + "</dd></div>" +
      "<div><dt>Hoje</dt><dd>" + hoje(l) + "</dd></div><div><dt>Proteção e regras</dt><dd>" + regras(l) + "</dd></div></dl>" +
      '<div class="px-des"></div>' + tecnico(l) +
      '<details class="px-mais"><summary>O que é o “×” do terreno</summary><p>“2×” quer dizer que a soma dos andares pode chegar ao dobro da área do terreno: 2 andares no terreno todo, ou 4 em metade dele. A altura de verdade depende de regras que só a ficha calcula. CA é o coeficiente de aproveitamento: o básico vale para todos; acima dele, até o máximo, só com outorga onerosa ou transferência de potencial (TDC).</p></details>';
  }

  /* ---------- "parecidos com este lote" (vem da ficha: #ref=lat,lon) ---------- */
  function origem(l) {
    var o = $("origem");
    if (!l) { o.hidden = true; return; }
    o.hidden = false;
    o.innerHTML = '<span class="k">Partindo da ficha</span><span>Lotes parecidos com o da ficha' + (l.bairro ? " (perto de <b>" + esc(l.bairro) + "</b>)" : "") + ": " + (l.zona ? "mesma zona (<b>" + esc(l.zona) + "</b>)" : "") + (l.zona && l.area ? " e " : "") + (l.area ? "área parecida (" + n0(l.area * 0.7) + " a " + n0(l.area * 1.3) + " m²)" : "") + '.</span><button type="button" class="link-btn" id="tirar-ref">Tirar este filtro</button>';
    $("tirar-ref").onclick = function () { S.ref = null; origem(null); perguntar(); };
  }

  /* ---------- o voo 3D (onde-voo.js) usa estas funções; se ele falhar, o SVG de 03 continua ---------- */
  function pedir(msg) { return new Promise(function (ok) { var r1 = ++req; msg.req = r1; pend[r1] = ok; w.postMessage(msg); }); }
  function expor(j) {
    window.ONDE = {
      regJ: j, regNomes: REG_NOMES, meta: META, toque: toque,
      quadrados: function () { return META.contornos.quadrados; },
      quadrado: function (k) { return pedir({ t: "quadrado", k: k }); },
      contornos: function (k) { return contornos(k); },
      linha: function (i) { return pedir({ t: "linha", i: i }).then(function (m) { return m.l; }); },
      htmlLote: htmlLote, desenho: desenho, semFiltro: semFiltro,
      compara: function () { return S.compara; },
      exemplos: function (n) {   // para abrir um lote: primeiro os sem tombamento nem risco, que são o caso comum
        if (!ultima) return "";
        var marcado = function (x) { return (x.restr || []).some(function (r) { return /tombado|IEPHA|IPHAN|municipal|escorregamento|inunda/i.test(r); }) ? 1 : 0; };
        return lista(ultima).slice().sort(function (p, q) { return marcado(p) - marcado(q); }).slice(0, n).map(linhaLote).join("");
      },
      retrato: function () { return pedir({ t: "retrato", bairros: S.lugar ? S.lugar.lista : null }).then(function (m) { return m.r; }); },
      so: function (c, v) { CAMPOS.forEach(function (k) { S[k] = ""; }); S[c] = v; S.arq = null; S.compara = false; S.ord = "pot"; mostrados = 6; perguntar(); },
      ref: function () { return !!S.ref; },
      lote: function (d) { var antes = S.lote && S.lote.i; S.lote = d || null; if ((S.lote && S.lote.i) !== antes) gravarHash(); },
      loteNoLink: function () { return S.lote; },
      sem: function (f) { travado = true; try {
        var st = history.state, de = S.lugar && S.lugar.rotulo, dl = S.lote && S.lote.i; f();
        // "voltar" de um bairro aberto a partir da regional: o passo de trás é a regional, não a cidade
        if (st && st.lugar && S.lugar && st.lugar !== S.lugar.rotulo) { var l = acharLugar(st.lugar, !/^Regional /.test(st.lugar)); if (l) { mostrados = 6; usarLugar(l); } }
        else if (st && st.nivel === 1.5 && st.prof && de === (S.lugar && S.lugar.rotulo) && dl == null) history.back();   // passo que a tela já tinha fechado: pula
      } finally { travado = false; } },
      regionalDe: function (bairro) { return BAIRRO_REG[bairro] || null; },
      arquiteto: function (a) { S.arq = a || null; mostrados = 6; perguntar(); },
      escalas: function (campos) { return pedir({ t: "escalas", campos: campos }).then(function (m) { return m.e; }); },
      arqAtual: function () { return S.arq || null; },
      lugar: function (nome) { mostrados = 6; usarLugar(nome ? acharLugar(nome) : null); },
      lugarAtual: function () { return S.lugar; },
      ultima: function () { return ultima; },
      rc: function () { return ultima ? contarRegionais(ultima.livre, ultima.basePB) : null; }
    };
    var cel = document.getElementById("voo");
    if (!cel || !cel.dataset.js) return;
    var s = document.createElement("script"); s.src = cel.dataset.js; s.async = true;
    s.onerror = function () { cel.classList.add("voo-falhou"); };
    document.head.appendChild(s);
  }

  /* ---------- worker ---------- */
  w.onmessage = function (e) {
    var m = e.data;
    if (m.t === "meta") {
      META = m.meta; NOMES = META.dicts.bairros.map(norm);
      $("lista-bairros").innerHTML = META.dicts.bairros.slice().sort(function (x, y) { return x.localeCompare(y, "pt-BR"); }).map(function (b) { return '<option value="' + esc(b) + '">'; }).join("");
      var data = (META.dados_de || "").split("-").reverse().join("/");
      $("r-data").textContent = data; $("c-base").textContent = META.n.toLocaleString("pt-BR") + " lotes · dados de " + data;
    }
    else if (m.t === "progresso") $("resumo").textContent = "Carregando os " + (META ? META.n.toLocaleString("pt-BR") : "") + " lotes de BH… " + Math.round(m.rec / m.total * 100) + "%";
    else if (m.t === "pronto") {
      META = Object.assign(META || {}, m.meta);
      fetch("/static/onde-regionais.json").then(function (r) { return r.json(); }).then(function (j) {
        REG_J = j;
        var r1 = ++req, pular = [];
        pend[r1] = function (mm) {
          REG = [];
          // o Hipercentro não é regional: os bairros dele contam na Centro-Sul (antes ficavam sem regional)
          var kh = REG_NOMES.indexOf("Hipercentro"), kc = REG_NOMES.indexOf("Centro-Sul");
          if (kh >= 0 && kc >= 0 && mm.membros[kh]) mm.membros[kc] = mm.membros[kc].concat(mm.membros[kh]);
          j.regionais.forEach(function (r, k) {
            if (k === kh) return;
            var nome = REG_NOMES[k] || r.nome;
            REG.push({ nome: nome, n: norm(nome), lista: mm.membros[k] });
            mm.membros[k].forEach(function (b) { BAIRRO_REG[META.dicts.bairros[b]] = nome; });
          });
          // a camada do Município entrou na conta: o botão diz o que ela conta
          var pt = document.querySelector('.q[data-c="pt"] button[data-v="sim"] small');
          if (pt && META.municipal) pt.textContent = "tombado, conjunto protegido pelo Município ou entorno (IEPHA, IPHAN)";
          expor(j);
          $("ops-lugar").innerHTML = '<button type="button" data-r="">Toda BH</button>' + REG.map(function (r) { return '<button type="button" data-r="' + r.nome + '">' + r.nome + "</button>"; }).join("");
          if (S._b) { var l = acharLugar(S._b, true); if (l) { S.lugar = l; if (l.tipo === "bairro") $("bairro").value = l.nome; } }
          if (S._ref) {
            var r2 = ++req;
            pend[r2] = function (pm) {
              // a zona e a área vêm da ficha (o ponto do endereço pode cair no lote vizinho); o lote mais perto só sai da lista
              var z = S._ref.z || (pm.l && pm.dist < 60 ? pm.l.zona : null), ar = S._ref.ar || (pm.l && pm.dist < 60 ? pm.l.area : null);
              if (z || ar) {
                S.ref = { lat: S._ref.lat, lon: S._ref.lon, z: S._ref.z, ar: S._ref.ar, q: { zona: z, aMin: ar ? ar * 0.7 : 0, aMax: ar ? ar * 1.3 : 0, i: pm.l && pm.dist < 30 ? pm.l.i : -1 } };
                origem({ bairro: pm.l && pm.dist < 60 ? pm.l.bairro : null, zona: z, area: ar });
              }
              perguntar();
            };
            w.postMessage({ t: "perto", req: r2, lat: S._ref.lat, lon: S._ref.lon });
          } else perguntar();
        };
        w.postMessage({ t: "regionais", req: r1, regionais: j.regionais, pular: pular });
      }).catch(function () { perguntar(); });
    }
    else if (m.t === "resposta") { if (m.req === reqP) resposta(m); }
    else if (pend[m.req]) { var f = pend[m.req]; delete pend[m.req]; f(m); }
    else if (m.t === "erro") $("resumo").textContent = "Não consegui carregar os dados (" + m.msg + "). Recarregue a página.";
  };
  // link novo na mesma página (voltar, ou um link com outro #): relê a pergunta
  window.addEventListener("hashchange", function () { if (history.state && history.state.nivel) return; S.lugar = null; S.compara = false; if (!/[#&]ref=/.test(location.hash)) { S.ref = null; origem(null); } lerHash(); if (S._b && NOMES) { var l = acharLugar(S._b, true); if (l) S.lugar = l; } $("bairro").value = S.lugar && S.lugar.tipo === "bairro" ? S.lugar.nome : ""; mostrados = 6; perguntar(); });
  lerHash(); marcarBotoes();
  w.postMessage({ t: "iniciar", base: "/busca/" });
})();
