/* "Explore a cidade pela lei" (v5, enquadramento de 23/12): perguntas de morador/estudante em células da ficha;
   a resposta vira as seções 02-07. Contagens sempre sobre o total filtrado. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var NS = "http://www.w3.org/2000/svg";
  var w = new Worker("/static/onde-worker.js");
  var META = null, req = 0, reqP = 0, pend = {}, ultima = null, mostrados = 12, qSel = null;
  var CAMPOS = ["z", "c", "a", "pt", "ad", "ce", "rs"];
  var S = { z: "", c: "alto", a: "", pt: "", ad: "", ce: "", rs: "", lugar: null, ord: "pot", ref: null, compara: false };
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
    if (location.hash.length < 2) return;
    var h = new URLSearchParams(location.hash.slice(1));
    // links antigos (#p=&o=) caem na pergunta padrão; só vale o que a página conhece
    if (CAMPOS.some(function (k) { return h.has(k); })) CAMPOS.forEach(function (k) { S[k] = h.get(k) || ""; });
    CAMPOS.forEach(function (k) { if (OPC[k].indexOf(S[k]) < 0) S[k] = ""; });
    if (h.get("ord") === "area") S.ord = "area";
    S._b = h.get("b") || "";
    try { var aq = JSON.parse(h.get("arq") || "null"); S.arq = aq && typeof aq === "object" ? aq : null; } catch (e) { S.arq = null; }
    var rf = h.get("ref"); if (rf) { if (!CAMPOS.some(function (k) { return h.has(k); })) S.c = ""; var pz = rf.split(","); S._ref = { lat: +pz[0], lon: +pz[1], z: h.get("zr") || null, ar: +h.get("ar") || null }; }
  }
  function gravarHash() {
    var h = new URLSearchParams();
    CAMPOS.forEach(function (k) { if (S[k]) h.set(k, S[k]); });
    if (!S.c) h.set("c", "");
    if (S.lugar) h.set("b", S.lugar.rotulo);
    if (S.ord !== "pot") h.set("ord", S.ord);
    if (S.arq) h.set("arq", JSON.stringify(S.arq));
    if (S.ref) { h.set("ref", S.ref.lat.toFixed(6) + "," + S.ref.lon.toFixed(6)); if (S.ref.z) h.set("zr", S.ref.z); if (S.ref.ar) h.set("ar", S.ref.ar); }
    history.replaceState(null, "", "#" + h.toString());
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
    ce: { sim: "tocam um eixo de comércio e serviço" }, rs: { sim: "têm risco mapeado de inundação ou escorregamento" }
  };
  function partes() { return ["pt", "rs", "ad", "a", "c", "z", "ce"].map(function (k) { return S[k] ? DESC[k][S[k]] : ""; }).filter(Boolean); }
  function eJunta(p) { return p.length < 2 ? p.join("") : p.slice(0, -1).join(", ") + " e " + p[p.length - 1]; }
  function lugarTxt() { return S.lugar ? (S.lugar.tipo === "regional" ? "na regional " + S.lugar.nome : "em " + S.lugar.nome) : "em toda BH"; }
  function lugarCap() { var t = lugarTxt(); return t.charAt(0).toUpperCase() + t.slice(1); }
  function resumo() {
    if (S.arq) { $("resumo").innerHTML = "Pergunta: <b>" + esc((window.ArqTxt ? ArqTxt(S.arq) : "lotes filtrados") + ", " + lugarTxt()) + "</b>"; return; }
    var p = partes();
    var mr = ["a", "pt", "ad", "ce", "rs"].filter(function (k) { return S[k]; }).map(function (k) { return DESC[k][S[k]]; });
    $("mais-resumo").textContent = mr.length ? mr.join(" · ") : "tamanho, patrimônio, regras especiais, comércio, risco";
    $("resumo").innerHTML = "Pergunta: <b>" + esc(p.length ? "lotes que " + eJunta(p) + ", " + lugarTxt() : "todos os lotes " + lugarTxt()) + "</b>";
  }
  function marcarBotoes() {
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
      var on = CAMPOS.every(function (k) { return (h.get(k) || "") === S[k]; }) && (h.get("ord") || "pot") === S.ord && !!b.dataset.compara === !!S.compara && !S.ref;
      b.classList.toggle("ativo", on); b.setAttribute("aria-pressed", on);
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".q button");
    if (b) { S[b.closest(".q").dataset.c] = b.dataset.v; S.compara = false; mostrados = 12; perguntar(); return; }
    var pr = e.target.closest && e.target.closest("#prontas button");
    if (pr) { pronta(pr); return; }
    var r = e.target.closest && e.target.closest("#ops-lugar button, [data-reg]");
    if (r) { var nome = r.dataset.r != null ? r.dataset.r : r.dataset.reg; mostrados = 12; usarLugar(nome ? acharLugar(nome) : null); return; }
    var bb = e.target.closest && e.target.closest("[data-bairro]");
    if (bb) { mostrados = 12; usarLugar(acharLugar(bb.dataset.bairro, true)); return; }
    var o = e.target.closest && e.target.closest(".ordem button");
    if (o) { S.ord = o.dataset.ord; mostrados = 12; S.compara = false; gravarHash(); marcarBotoes(); if (ultima) prancha(ultima); return; }
  });
  // pergunta pronta: zera as respostas, aplica as dela e desce até a resposta (ou até o campo do bairro)
  function pronta(pr) {
    var h = new URLSearchParams(pr.dataset.q);
    CAMPOS.forEach(function (k) { S[k] = h.get(k) || ""; });
    S.ord = h.get("ord") || "pot"; S.compara = !!pr.dataset.compara;
    if (S.compara && S.lugar) { S.lugar = null; $("bairro").value = ""; }
    var maisAberto = ["a", "pt", "ad", "ce", "rs"].some(function (k) { return S[k]; });
    if (maisAberto) $("mais-q").open = true;
    mostrados = 12; perguntar();
    if (window.OndeVoo) try { OndeVoo.cidade(); } catch (e) {}
    if (pr.dataset.foco === "bairro" && !S.lugar) { $("s1").scrollIntoView({ behavior: "smooth", block: "start" }); setTimeout(function () { $("bairro").focus({ preventScroll: true }); }, 500); dica("Digite o seu bairro: a resposta se ajusta a ele."); }
    else $("s2").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  var campoB = $("bairro"), tB = 0;
  function bairroDigitado(final) {
    var t = campoB.value; clearTimeout(tB);
    if (!t.trim()) { if (S.lugar && S.lugar.tipo === "bairro") usarLugar(null); dica(""); return; }
    var l = acharLugar(t, !/^regional\s/i.test(t));
    if (l) { dica(""); S.lugar = l; mostrados = 12; perguntar(); }
    else if (final) {
      var p = parecidos(t);
      dica(p.length ? "Bairros com esse nome: " + p.map(function (b) { return '<button type="button" class="link-btn" data-bairro="' + esc(b) + '">' + esc(b) + "</button>"; }).join(", ") + "." : "Não achei esse bairro na lista da PBH. Apague para perguntar em toda BH.");
    }
  }
  function dica(h) { var d = $("lugar-dica"); d.innerHTML = h || "As nove regionais da Prefeitura. Cada bairro conta inteiro na regional onde fica o centro dos seus lotes (aproximado na divisa)."; d.classList.toggle("erro-dica", !!h && !/^Digite/.test(h)); }
  campoB.addEventListener("input", function () { clearTimeout(tB); tB = setTimeout(function () { bairroDigitado(false); }, 300); });
  campoB.addEventListener("change", function () { bairroDigitado(true); });
  campoB.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); campoB.blur(); bairroDigitado(true); } });

  $("copiar").addEventListener("click", function () {
    var b = this; (navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject()).then(function () { b.textContent = "Link copiado"; setTimeout(function () { b.textContent = "Copiar link desta pergunta"; }, 1800); }).catch(function () {});
  });

  /* ---------- 02 resposta ---------- */
  function animar(el, para) {
    var de = +(el.dataset.v || 0), t0 = performance.now(), dur = 450;
    el.dataset.v = para;
    (function passo(t) {
      var k = Math.min(1, (t - t0) / dur); k = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(de + (para - de) * k).toLocaleString("pt-BR");
      if (k < 1 && el.dataset.v == para) requestAnimationFrame(passo);
    })(t0);
    setTimeout(function () { if (el.dataset.v == para) el.textContent = para.toLocaleString("pt-BR"); }, dur + 80);
  }
  function contarRegionais(livre, base) {
    var t = 0; for (var k = 0; k < livre.length; k++) t += livre[k];
    var soma = function (arr) { return REG.map(function (r) { var s = 0; r.lista.forEach(function (b) { s += arr[b]; }); return s; }); };
    var por = soma(livre), bs = soma(base);
    return { toda: t, por: por, base: bs, pct: por.map(function (v, j) { return bs[j] ? v / bs[j] * 100 : 0; }) };
  }
  var pct = function (x) { return x.toLocaleString("pt-BR", { maximumFractionDigits: x < 10 ? 1 : 0 }) + "%"; };
  // a frase-resumo: tudo contado sobre o total filtrado (nunca sobre a lista de exemplos)
  function frase(m, rc) {
    var p = partes();
    var t = !p.length ? lugarCap() + " há <b>" + m.total.toLocaleString("pt-BR") + "</b> lotes no cadastro da Prefeitura"
      : m.total ? lugarCap() + ", <b>" + m.total.toLocaleString("pt-BR") + "</b> lotes (" + pct(m.total / (m.base || 1) * 100) + " dos " + m.base.toLocaleString("pt-BR") + ") " + esc(eJunta(p))
      : lugarCap() + ", nenhum dos " + m.base.toLocaleString("pt-BR") + " lotes responde a esta pergunta";
    if (m.total && !S.lugar) {
      var ord = rc.pct.map(function (v, j) { return j; }).sort(function (x, y) { return rc.pct[y] - rc.pct[x]; });
      var jn = rc.por.indexOf(Math.max.apply(null, rc.por));
      if (S.compara) {
        var jp = REG.findIndex(function (r) { return r.nome === "Pampulha"; }), jc = REG.findIndex(function (r) { return r.nome === "Centro-Sul"; });
        if (jp >= 0 && jc >= 0) t += ". Comparando: são " + pct(rc.pct[jc]) + " dos lotes da Centro-Sul e " + pct(rc.pct[jp]) + " dos da Pampulha. Troque a pergunta em 01 e a comparação acompanha";
      } else {
        t += ". Em número, a maior parte fica na regional " + REG[jn].nome + " (" + pct(rc.por[jn] / m.total * 100) + " da resposta)";
        t += ord[0] === jn ? ", que também é onde pesa mais: " + pct(rc.pct[jn]) + " dos lotes de lá" : "; em proporção, pesa mais na " + REG[ord[0]].nome + " (" + pct(rc.pct[ord[0]]) + " dos lotes de lá)";
      }
    }
    $("frase").innerHTML = t + ".";
  }
  function resposta(m) {
    ultima = m;
    document.body.classList.remove("onde-pensando");
    $("cidade").setAttribute("aria-busy", "false");
    animar($("r-total"), m.total); animar($("br-n"), m.total);
    $("r-de").textContent = pct(m.total / (m.base || 1) * 100) + " dos " + m.base.toLocaleString("pt-BR") + " lotes " + lugarTxt();
    // onde se concentram: a regional (sem lugar) ou o bairro (com lugar)
    var rc = contarRegionais(m.livre, m.basePB);
    frase(m, rc);
    if (!S.lugar) {
      var jm = 0; rc.por.forEach(function (v, j) { if (v > rc.por[jm]) jm = j; });
      $("r-onde").innerHTML = m.total ? '<button type="button" class="link-btn" data-reg="' + REG[jm].nome + '">Regional ' + REG[jm].nome + "</button>" : "—";
      $("r-onde-sub").textContent = m.total ? n0(rc.por[jm]) + " lotes, " + Math.round(rc.por[jm] / m.total * 100) + "% da resposta" : "";
    } else {
      var b0 = m.bairros[0];
      $("r-onde").textContent = b0 ? (META.dicts.bairros[b0[0]] || "Bairro não verificado") : "—";
      $("r-onde-sub").textContent = b0 ? n0(b0[1]) + " lotes" : "";
    }
    var f = m.fora, nv = f.z + f.c + f.pt + f.rs, partes = [];
    if (f.z) partes.push(n0(f.z) + " sem zona no mapa da lei");
    if (f.c) partes.push(n0(f.c) + " sem esse número nos dados da Prefeitura (três em cada quatro em vilas e conjuntos, ZEIS e AEIS, que têm regra própria)");
    if (f.pt || f.rs) partes.push(n0(f.pt + f.rs) + " sem as camadas de patrimônio e risco");
    animar($("r-nv"), nv);
    $("r-nv-sub").textContent = nv ? partes.join("; ") + ". A ficha de cada um diz o resto." : "Nenhum lote ficou de fora por falta de dado.";
    contagens(m, rc);
    mapaRegionais(rc);
    bairros(m);
    prancha(m);
    planta0(m);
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

  /* ---------- 03 regionais e bairros ---------- */
  var MR = null;
  function montarMapa(j) {
    var svg = $("mapa-reg"), x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, cl = Math.cos(-19.9 * Math.PI / 180);
    j.regionais.forEach(function (r) { r.aneis.forEach(function (a) { a.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); }); });
    var W = 400, k = W / ((x1 - x0) * cl), H = (y1 - y0) * k;
    var X = function (lon) { return ((lon - x0) * cl * k).toFixed(1); }, Y = function (lat) { return ((y1 - lat) * k).toFixed(1); };
    svg.setAttribute("viewBox", "-4 -4 " + (W + 8) + " " + (H + 8).toFixed(0));
    var h = "", rot = "";
    MR = [];
    j.regionais.forEach(function (r, i) {
      var nome = REG_NOMES[i]; if (nome === "Hipercentro") return;
      var d = "", sx = 0, sy = 0, n = 0, mx = 0, areaMax = 0, best = null;
      r.aneis.forEach(function (a) {
        if (a.length > areaMax) { areaMax = a.length; best = a; }
        a.forEach(function (p, q) { d += (q ? "L" : "M") + X(p[0]) + " " + Y(p[1]); }); d += "Z";
      });
      best.forEach(function (p) { sx += +X(p[0]); sy += +Y(p[1]); n++; });
      h += '<path class="reg" data-reg="' + nome + '" tabindex="0" role="button" aria-label="Regional ' + nome + '" d="' + d + '"><title>' + nome + "</title></path>";
      rot += '<text class="reg-t" data-rot="' + nome + '" x="' + (sx / n).toFixed(0) + '" y="' + (sy / n).toFixed(0) + '">' + nome + '</text><text class="reg-n mono" data-n="' + nome + '" x="' + (sx / n).toFixed(0) + '" y="' + (sy / n + 16).toFixed(0) + '"></text>';
      MR.push(nome);
    });
    svg.innerHTML = h + '<g aria-hidden="true">' + rot + "</g>";
    svg.addEventListener("keydown", function (e) { var p = e.target.closest(".reg"); if (p && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); p.dispatchEvent(new MouseEvent("click", { bubbles: true })); } });
  }
  function mapaRegionais(rc) {
    if (!MR) return;
    var max = Math.max.apply(null, rc.pct.concat([0.0001]));
    REG.forEach(function (r, j) {
      var p = $("mapa-reg").querySelector('.reg[data-reg="' + r.nome + '"]'); if (!p) return;
      var a = rc.por[j] ? 0.12 + 0.88 * Math.sqrt(rc.pct[j] / max) : 0;
      p.style.setProperty("--a", a.toFixed(3));
      // nome claro sobre a regional mais escura (texto escuro some no terracota forte)
      Array.prototype.forEach.call($("mapa-reg").querySelectorAll('[data-rot="' + r.nome + '"]'), function (t) { t.classList.toggle("claro", a > 0.62); });
      p.classList.toggle("sel", !!(S.lugar && (S.lugar.nome === r.nome || (S.lugar.tipo === "bairro" && BAIRRO_REG[S.lugar.nome] === r.nome))));
      var t = $("mapa-reg").querySelector('[data-n="' + r.nome + '"]'); if (t) t.textContent = pct(rc.pct[j]);
    });
  }
  function bairros(m) {
    var nb = META.dicts.bairros, max = m.bairros.length ? m.bairros[0][1] : 1;
    $("b-titulo").textContent = (S.lugar ? (S.lugar.tipo === "regional" ? "Bairros da regional " + S.lugar.nome : "O bairro escolhido") : "Bairros com mais lotes na resposta") + (m.nBairros > 1 ? " · " + m.nBairros + " com algum" : "");
    $("bairros").innerHTML = m.bairros.slice(0, S.lugar && S.lugar.tipo === "bairro" ? 1 : 10).map(function (b) {
      var nome = b[0] < nb.length ? nb[b[0]] : null;
      return "<li>" + (nome ? '<button type="button" class="b-nome" data-bairro="' + esc(nome) + '">' + esc(nome) + "</button>" : '<span class="b-nome">Bairro não verificado</span>') +
        '<span class="b-reg mono">' + (nome && BAIRRO_REG[nome] ? BAIRRO_REG[nome] : "") + '</span><span class="b-barra"><i style="width:' + (b[1] / max * 100).toFixed(1) + '%"></i></span><span class="b-n mono">' + b[1].toLocaleString("pt-BR") + "</span></li>";
    }).join("") || '<li class="b-vazio sub">Nenhum lote responde. Troque uma das respostas em 01: o número em cada opção mostra quantos lotes ela devolve.</li>';
    if (S.lugar && S.lugar.tipo === "bairro") $("bairros").insertAdjacentHTML("beforeend", '<li class="b-volta"><button type="button" class="link-btn" data-reg="' + (BAIRRO_REG[S.lugar.nome] || "") + '">Ver a regional ' + (BAIRRO_REG[S.lugar.nome] || "") + "</button> · <button type=\"button\" class=\"link-btn\" data-r=\"\">toda BH</button></li>");
  }

  /* ---------- 04 prancha: os lotes desenhados na mesma escala ---------- */
  var QUADS = {};   // E_N -> Promise<{linha: path em dm}>
  function chaveQ(k) { var q = META.contornos.quadrados[k]; return q[0] + "_" + q[1]; }
  function contornos(k) {
    var ch = chaveQ(k);
    if (!QUADS[ch]) QUADS[ch] = fetch("/busca/c/" + ch + ".bin?v=" + encodeURIComponent(META.gerado)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(ler);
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
    var ls = lista(m).slice(0, mostrados), el = $("prancha");
    el.classList.add("trocando");
    $("mais").hidden = lista(m).length <= mostrados;
    $("prancha-nota").textContent = "Exemplos tirados da resposta, não um ranking: a conta de 02 e 03 vale para todos os " + n0(m.total) + " lotes. \u201c2×\u201d pode ser 2 andares no terreno todo ou 4 andares em metade dele; a altura de verdade depende de regras que só a ficha calcula. CA é o coeficiente de aproveitamento: o básico vale para todos; acima dele, até o máximo, só com outorga onerosa ou transferência de potencial (TDC)." + (m.glebas ? " " + n0(m.glebas) + " lotes com mais de 1 hectare ou em área de grande equipamento ou de preservação ficam fora destes exemplos (continuam acesos no mapa)." : "");
    var reqLocal = ++req; el.dataset.req = reqLocal;
    Promise.all(ls.map(function (l) { return contornos(l.quad).then(function (c) { return c[l.i] || null; }, function () { return null; }); })).then(function (formas) {
      if (el.dataset.req != reqLocal) return;
      // uma escala só para todos (lição da v3): o maior lado manda, mas um lote enorme não encolhe os outros
      var lados = formas.map(function (f) { if (!f) return 0; var b = caixa(f); return Math.max(b[2] - b[0], b[3] - b[1]); }).filter(Boolean).sort(function (a, b) { return a - b; });
      var ref = lados.length ? lados[Math.min(lados.length - 1, Math.floor(lados.length * 0.85))] : 400;
      var esc10 = 180 / ref;   // px por dm na caixa de 200 px
      var barra = [50, 100, 200, 500, 1000].filter(function (b) { return b * 10 * esc10 <= 90; }).pop() || 50;   // m
      $("escala").textContent = "mesma escala em todos · barra de " + barra + " m · norte para cima";
      el.innerHTML = ls.map(function (l, k) { return cartaoLote(l, formas[k], esc10, barra); }).join("") || '<p class="sub">' + (m.glebas ? "Aqui todos os lotes da resposta são áreas com mais de 1 hectare, ou de grande equipamento ou preservação, por isso não entram nos exemplos. Eles estão acesos no mapa: clique num deles." : "Nenhum lote para mostrar.") + "</p>";
      requestAnimationFrame(function () { el.classList.remove("trocando"); });
    });
  }
  function caixa(aneis) {
    var b = [Infinity, Infinity, -Infinity, -Infinity];
    aneis.forEach(function (a) { a.forEach(function (p) { if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1]; }); });
    return b;
  }
  function cartaoLote(l, f, e, barra) {
    var svg = '<svg viewBox="0 0 200 200" class="lote-svg" aria-hidden="true">';
    var fora = false;
    if (f) {
      var b = caixa(f), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
      fora = Math.max(b[2] - b[0], b[3] - b[1]) * e > 196;
      var d = f.map(function (a) { return a.map(function (p, i) { return (i ? "L" : "M") + (100 + (p[0] - cx) * e).toFixed(1) + " " + (100 - (p[1] - cy) * e).toFixed(1); }).join("") + "Z"; }).join("");
      svg += '<path class="lote-f" d="' + d + '"/>';
    } else svg += '<text x="100" y="104" text-anchor="middle" class="lote-sem">desenho não verificado</text>';
    // a barra de escala vai dentro de cada desenho: no celular o cartão encolhe e uma barra de fora mentiria
    var bw = (barra * 10 * e).toFixed(1);
    svg += '<path class="lote-escala" d="M8 188V192H' + (8 + +bw) + 'V188"/><text class="lote-escala-t" x="' + (12 + +bw) + '" y="192">' + barra + " m</text></svg>";
    var reg = l.bairro && BAIRRO_REG[l.bairro] ? BAIRRO_REG[l.bairro] : "";
    return '<div class="lote">' +
      '<div class="lote-cab"><span class="lote-b">' + esc(l.bairro || "Bairro não verificado") + '</span><span class="mono">' + esc(reg || "regional não verificada") + "</span></div>" +
      '<div class="lote-des">' + svg + (fora ? '<span class="lote-fora mono">maior que a escala</span>' : "") + "</div>" +
      '<p class="lote-frase">' + fraseLote(l) + "</p>" + tecnico(l) +
      '<dl class="lote-dl"><div><dt>Terreno</dt><dd>' + m2(l.area) + "</dd></div><div><dt>Tipo de área</dt><dd>" + esc(zonaTxt(l.zona)) + "</dd></div>" +
      "<div><dt>Hoje</dt><dd>" + hoje(l) + "</dd></div><div><dt>Proteção e regras</dt><dd>" + regras(l) + "</dd></div></dl>" +
      '<div class="lote-acoes"><a class="botao botao-mini" href="' + linkFicha(l) + '">Ver ficha completa →</a><button type="button" class="link-btn" data-quadra="' + chaveQ(l.quad) + '" data-i="' + l.i + '">Ver no mapa</button></div></div>';
  }
  var nv = "Não verificado";
  var num = function (x) { return x.toLocaleString("pt-BR", { maximumFractionDigits: 1 }); };
  // o lote em uma frase de leigo: o múltiplo do terreno, nunca "andares" (a altura depende de regras que este índice não tem)
  function fraseLote(l) {
    if (l.caMax == null) return "Quanto se pode construir aqui: Não verificado.";
    var conta = "<b>" + num(l.caMax) + "×</b> a área do terreno" + (l.potMax != null ? ": cerca de " + m2(l.potMax) + " somando os andares" : "") + ".", av = avisoLote(l);
    // com tombamento ou risco, o número do zoneamento sozinho engana: a frase muda e o aviso vem logo abaixo
    return (av ? "O zoneamento permitiria até " : "Pode construir até ") + conta + av;
  }
  function avisoLote(l) {
    var r = (l.restr || []).join(" · "), a = [];
    if (/tombado/i.test(r)) a.push("<b>Bem tombado.</b> Obra ou demolição aqui depende do órgão de patrimônio, e pode não ser permitida.");
    else if (/IEPHA|IPHAN/i.test(r)) a.push("<b>Área de proteção do patrimônio.</b> O projeto precisa passar pelo órgão responsável.");
    if (/escorregamento|inunda/i.test(r)) a.push("<b>Risco mapeado</b> pela Prefeitura: " + esc((l.restr || []).filter(function (x) { return /escorregamento|inunda/i.test(x); }).join(", ").toLowerCase()) + ".");
    if (l.restrNV) a.push("<b>Patrimônio e risco: não verificado</b> neste lote.");
    return a.length ? '<span class="lote-aviso">' + a.join("<br>") + "</span>" : "";
  }
  var ZPLANA = [[/^OP-/, "a lei quer mais gente"], [/^OM-/, "a lei segura o crescimento"], [/^PA-/, "verde a preservar"], [/^CR$/, "centralidade regional"], [/^(ZEIS|AEIS)/, "interesse social"], [/^AGE/, "grande equipamento"]];
  // a linha do estudante: o termo técnico, com o que ele quer dizer
  function tecnico(l) {
    if (l.caMax == null) return "";
    var t = "CA máx. " + num(l.caMax) + (l.caBas != null ? " · básico " + num(l.caBas) : "");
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
    var r = (l.restr || []).filter(function (x) { return /tombado|IEPHA|IPHAN|escorregamento|inunda/i.test(x); });
    var t = r.concat(l.ades || []);
    return t.length ? esc(t.join(" · ")) : "nenhuma mapeada";
  }
  $("mais").addEventListener("click", function () { mostrados += 12; if (ultima) prancha(ultima); });
  function linkFicha(l) { return "/consulta?lat=" + l.lat.toFixed(6) + "&lon=" + l.lon.toFixed(6); }

  /* ---------- 05 a quadra (planta de 1 km, da v4) ---------- */
  var alvo = null;
  function planta0(m) {
    // mantém o quadrado escolhido se ainda tiver candidatos; senão, o do primeiro lote da lista
    var qs = META.contornos.quadrados, l0 = lista(m)[0], k = -1;
    for (var j = 0; j < qs.length; j++) if (qSel === qs[j][0] + "_" + qs[j][1] && m.porQuad[j]) k = j;
    if (k < 0 && l0) { k = l0.quad; alvo = l0.i; }
    if (k >= 0) abrirQuadrado(chaveQ(k), false);
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-quadra]"); if (!b) return;
    alvo = +b.dataset.i; abrirQuadrado(b.dataset.quadra, true);
  });
  function abrirQuadrado(q, rolar) {
    var k = -1, qs = META.contornos.quadrados;
    for (var j = 0; j < qs.length; j++) if (qs[j][0] + "_" + qs[j][1] === q) k = j;
    if (k < 0) return;
    qSel = q;
    $("planta-caixa").classList.add("carregando");
    if (rolar) $("s5").scrollIntoView({ behavior: "smooth", block: "start" });
    var r1 = ++req;
    pend[r1] = function (m) {
      $("q-nome").textContent = m.bairros && m.bairros.length ? "1 km em " + m.bairros.join(" e ") : "contornos reais · 1 km";
      contornos(k).then(function (c) { if (qSel === q) desenhar(c, m.linhas); })
        .catch(function () { $("planta-vazia").textContent = "Não consegui baixar os contornos deste quadrado. Tente de novo."; $("planta-caixa").classList.remove("carregando"); });
    };
    w.postMessage({ t: "quadrado", req: r1, k: k });
  }
  function desenhar(c, linhas) {
    var cand = {}; linhas.forEach(function (i) { cand[i] = 1; });
    var fundo = [], dest = [], bx = [Infinity, Infinity, -Infinity, -Infinity], ba = null;
    Object.keys(c).forEach(function (li) {
      li = +li;
      var d = c[li].map(function (a) { return a.map(function (p, i) { return (i ? "L" : "M") + p[0] + " " + (10000 - p[1]); }).join("") + "Z"; }).join("");
      if (cand[li]) {
        var b = caixa(c[li]);
        if (li === alvo) ba = b;
        bx = [Math.min(bx[0], b[0]), Math.min(bx[1], 10000 - b[3]), Math.max(bx[2], b[2]), Math.max(bx[3], 10000 - b[1])];
        dest.push([li, d]);
      } else fundo.push(d);
    });
    var vb = "0 0 10000 10000";
    if (ba) {   // enquadra o lote escolhido com a vizinhança (≈ 300 m)
      var cx = (ba[0] + ba[2]) / 2, cy = 10000 - (ba[1] + ba[3]) / 2, L = Math.max(3000, (ba[2] - ba[0]) * 3);
      vb = (cx - L / 2).toFixed(0) + " " + (cy - L / 2).toFixed(0) + " " + L + " " + L;
    } else if (dest.length) {
      var cx2 = (bx[0] + bx[2]) / 2, cy2 = (bx[1] + bx[3]) / 2, L2 = Math.max(3000, (bx[2] - bx[0]) * 1.15, (bx[3] - bx[1]) * 1.15);
      vb = (cx2 - L2 / 2).toFixed(0) + " " + (cy2 - L2 / 2).toFixed(0) + " " + L2.toFixed(0) + " " + L2.toFixed(0);
    }
    var svg = $("planta");
    svg.setAttribute("viewBox", vb);
    svg.innerHTML = '<path class="lt f" d="' + fundo.join("") + '"/>' +
      dest.map(function (x) { return '<path class="lt toque" data-i="' + x[0] + '" d="' + x[1] + '"/>'; }).join("") +
      dest.map(function (x, n) { return '<path class="lt c' + (x[0] === alvo ? " alvo" : "") + '" data-i="' + x[0] + '" tabindex="0" role="button" aria-label="Lote da resposta ' + (n + 1) + '" d="' + x[1] + '"/>'; }).join("");
    $("planta-vazia").textContent = dest.length ? dest.length.toLocaleString("pt-BR") + " lotes da resposta entre " + Object.keys(c).length.toLocaleString("pt-BR") + " lotes deste quadrado. " + (toque ? "Toque" : "Clique") + " num lote em destaque para ver os números." : "Nenhum lote da resposta neste quadrado.";
    $("planta-caixa").classList.remove("carregando"); $("planta-caixa").classList.add("tem");
    if (alvo != null && cand[alvo] && ba) cartao(alvo); else fecharCartao();
  }
  function escolher(p) {
    Array.prototype.forEach.call($("planta").querySelectorAll(".alvo"), function (x) { x.classList.remove("alvo"); });
    p.classList.add("alvo"); cartao(+p.dataset.i);
  }
  $("planta").addEventListener("click", function (e) {
    var p = e.target.closest && e.target.closest("path.c, path.toque"); if (!p) return;
    p = this.querySelector('path.c[data-i="' + p.dataset.i + '"]'); if (p) escolher(p);
  });
  $("planta").addEventListener("keydown", function (e) {
    var p = e.target.closest && e.target.closest("path.c");
    if (p && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); escolher(p); }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("cartao").hidden) fecharCartao(); });
  function fecharCartao() { var c = $("cartao"); if (c.hidden) return; c.classList.remove("aberto"); setTimeout(function () { c.hidden = true; }, 250); }
  function cartao(i) {
    var r1 = ++req;
    pend[r1] = function (m) {
      var l = m.l, c = $("cartao");
      c.innerHTML = '<button type="button" class="cartao-x" aria-label="Fechar">×</button>' + htmlLote(l);
      c.hidden = false; requestAnimationFrame(function () { c.classList.add("aberto"); });
    };
    w.postMessage({ t: "linha", req: r1, i: i });
  }
  function htmlLote(l) {
    return '<p class="mono">' + esc(l.bairro || "Bairro não verificado") + "</p>" +
        '<p class="lote-frase">' + fraseLote(l) + "</p>" + tecnico(l) +
        "<dl><div><dt class='mono'>Terreno</dt><dd>" + m2(l.area) + "</dd></div><div><dt class='mono'>Tipo de área</dt><dd>" + esc(zonaTxt(l.zona)) + "</dd></div>" +
        "<div><dt class='mono'>Hoje</dt><dd>" + hoje(l) + "</dd></div><div><dt class='mono'>Proteção e regras</dt><dd>" + regras(l) + "</dd></div></dl>" +
        '<a class="botao" href="' + linkFicha(l) + '">Ver ficha completa →</a>';
  }
  $("cartao").addEventListener("click", function (e) { if (e.target.closest(".cartao-x")) fecharCartao(); });

  /* ---------- barra da resposta no celular (enquanto se responde 01) ---------- */
  if ("IntersectionObserver" in window) {
    var vis01 = false, vis04 = false, barra = $("barra-resposta");
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (x) { if (x.target.id === "s1") vis01 = x.isIntersecting; else vis04 = x.isIntersecting; });
      barra.classList.toggle("on", vis01 && !vis04 && !!ultima);
    }, { threshold: 0 });
    io.observe($("s1")); io.observe($("s4"));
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
      htmlLote: htmlLote,
      arquiteto: function (a) { S.arq = a || null; mostrados = 12; perguntar(); },
      arqAtual: function () { return S.arq || null; },
      lugar: function (nome) { mostrados = 12; usarLugar(nome ? acharLugar(nome) : null); },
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
        REG_J = j; montarMapa(j);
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
  window.addEventListener("hashchange", function () { S.lugar = null; S.compara = false; lerHash(); if (S._b && NOMES) { var l = acharLugar(S._b, true); if (l) S.lugar = l; } $("bairro").value = S.lugar && S.lugar.tipo === "bairro" ? S.lugar.nome : ""; mostrados = 12; perguntar(); });
  lerHash(); marcarBotoes();
  // no celular os critérios secundários começam recolhidos (a resposta fica a um polegar da pergunta), salvo se a URL usa algum
  if (matchMedia("(max-width: 620px)").matches && !S.a && !S.pt && !S.ad && !S.ce && !S.rs) $("mais-q").open = false;
  w.postMessage({ t: "iniciar", base: "/busca/" });
})();
