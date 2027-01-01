/* Entrada, variação 2C: "para quem é você?". Os balões da versão 2 em volta do lote e, no pé, quem está olhando: a escolha
   reorganiza os balões (lugar, tamanho, qual dado e qual frase) e apaga um pouco os outros, sem esconder nenhum.
   Só age com .ficha[data-aba="inicio"]; ao sair, devolve o mapa e a página como estavam. Nenhum número é inventado:
   tudo vem de fatos.js, das células da ficha ou do contorno do lote; o que não veio fica "Não verificado" ou de fora. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), mapaEl = document.getElementById("mapa-lote");
  if (!ficha || !mapaEl || !window.GabEntrada) return;
  var html = document.documentElement, LAT = +mapaEl.dataset.lat, LON = +mapaEl.dataset.lon;
  var NS = "http://www.w3.org/2000/svg";

  var ICO = {
    lei: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7",
    estudar: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
    transporte: "M8 3h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3M5 11h14M8 21l2-4M16 21l-2-4M9 14h.01M15 14h.01",
    entorno: "M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5",
    levar: "M12 3v12m0 0l-4-4m4 4l4-4M5 20h14",
    mercado: "M4 20V11M10 20V4M16 20v-7M22 20H2"
  };
  var G = window.GabEntrada;
  var ITENS = ["lei", "estudar", "transporte", "entorno", "levar", "mercado"].map(function (k) { return { k: k, t: G.nomes[k] }; });

  /* ---------- quem olha: onde fica cada balão (de cima para baixo) e o tamanho: g = importa muito, m = importa, p = apagado ---------- */
  var QUEM = {
    todos: { t: "Todos", c: "Todos", q: "Quem está olhando?", esq: ["lei", "estudar", "mercado"], dir: ["transporte", "entorno", "levar"],
      tam: { lei: "m", estudar: "m", transporte: "m", entorno: "m", levar: "m", mercado: "m" }, cel: ["lei", "estudar", "transporte", "entorno", "levar", "mercado"] },
    morar: { t: "Vou morar", c: "Morar", q: "Como é o dia a dia aqui?", esq: ["transporte", "estudar", "lei"], dir: ["entorno", "mercado", "levar"],
      tam: { transporte: "g", entorno: "g", estudar: "m", lei: "p", mercado: "p", levar: "p" }, cel: ["transporte", "entorno", "estudar", "lei", "levar", "mercado"] },
    comprar: { t: "Vou comprar", c: "Comprar", q: "Quanto cabe e o que limita?", esq: ["estudar", "lei", "levar"], dir: ["mercado", "transporte", "entorno"],
      tam: { estudar: "g", mercado: "g", lei: "m", transporte: "p", entorno: "p", levar: "p" }, cel: ["estudar", "mercado", "lei", "transporte", "levar", "entorno"] },
    arquiteto: { t: "Arquiteto", c: "Arquiteto", q: "Quais são os limites do projeto?", esq: ["lei", "transporte", "mercado"], dir: ["estudar", "levar", "entorno"],
      tam: { lei: "g", estudar: "g", levar: "m", transporte: "p", entorno: "p", mercado: "p" }, cel: ["lei", "estudar", "levar", "transporte", "entorno", "mercado"] },
    estudante: { t: "Estudante", c: "Estudante", q: "Como ler este lote?", esq: ["estudar", "lei", "mercado"], dir: ["entorno", "levar", "transporte"],
      tam: { estudar: "g", entorno: "g", lei: "m", levar: "m", transporte: "p", mercado: "p" }, cel: ["estudar", "entorno", "lei", "levar", "transporte", "mercado"] }
  };
  var quem = "todos";
  try { quem = sessionStorage.getItem("gab-quem") || quem; } catch (e) {}
  if (!QUEM[quem]) quem = "todos";
  var D = {}, forma = null, area = { cima: 0, baixo: 0 }, trocas = 0;   // D: o que já chegou de cada fonte; forma: contorno do lote
  var el = null, svg = null, balao = {}, traco = {}, anel = null, folha = null, chave = null, aberto = null;
  var ativa = false, saindo = false, relogio = 0, pose = null, lote = null, loteZoom = null, ouvindo = null, agendados = [];

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function n0(v) { return Math.round(v).toLocaleString("pt-BR"); }
  function icone(k) { return '<svg class="e8-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICO[k] + '"/></svg>'; }
  function noEstreito() { return window.innerWidth < 760; }
  function toque() { return window.matchMedia("(hover: none)").matches; }

  /* ---------- desenhos pequenos, no traço da casa ---------- */
  function cel(rotulo) {   // valor de uma célula da ficha, com vírgula decimal
    var k = [].filter.call(ficha.querySelectorAll(".cel .k"), function (x) { return x.textContent.replace(/\s+/g, " ").trim() === rotulo; })[0], v = k && k.parentNode.querySelector(".v");
    return v ? v.textContent.replace(/\s+/g, " ").trim().replace(/(\d)\.(\d)/g, "$1,$2") : "";
  }
  function pontos(min) {   // um ponto por minuto, em grupos de cinco
    if (!min || min > 60) return "";
    var h = "";
    for (var i = 0; i < min; i += 5) h += "<span>" + "<i></i>".repeat(Math.min(5, min - i)) + "</span>";
    return '<span class="e8-pts" aria-hidden="true">' + h + "</span>";
  }
  function tempos(lista) {   // nome, trilho proporcional e minutos: a mesma escala em todas as linhas
    var max = Math.max.apply(null, lista.map(function (x) { return x[1]; }));
    return '<span class="e8-tempos">' + lista.map(function (x) {
      return "<span><u>" + esc(x[0]) + '</u><s aria-hidden="true"><i style="width:' + (x[1] / max * 100).toFixed(1) + '%"></i></s><b>' + x[1] + " min</b></span>";
    }).join("") + "</span>";
  }
  function barra(b, x) {   // básico cheio dentro do máximo em contorno, em escala
    if (!b || !x || x <= b) return "";
    return '<span class="e8-barra" aria-hidden="true"><i style="width:' + (b / x * 100).toFixed(1) + '%"></i></span><span class="e8-pes"><span><b>' + n0(b) + '</b> sem pagar</span><span>até <b>' + n0(x) + "</b> pagando</span></span>";
  }
  function anos(M) {
    if (!M.anos || M.anos.length < 2) return "";
    var a = M.anos.slice(-4), max = Math.max.apply(null, a.map(function (x) { return x.v; }));
    return '<span class="e8-anos">' + a.map(function (x) { return "<span><b>" + n0(x.v) + '</b><i style="height:' + Math.round(x.v / max * 34) + 'px"></i><u>' + esc(x.a) + "</u></span>"; }).join("") + "</span>";
  }
  function tabela(linhas) {
    return '<span class="e8-tab">' + linhas.filter(function (l) { return l[1]; }).map(function (l) { return "<span><u>" + esc(l[0]) + "</u><b>" + esc(l[1]) + "</b></span>"; }).join("") + "</span>";
  }
  function contorno(nos) {   // o próprio lote, com o norte para cima; nos = marca os vértices, como no CAD
    if (!forma) return "";
    var k = Math.cos(LAT * Math.PI / 180), xs = forma.map(function (p) { return p[0] * k; }), ys = forma.map(function (p) { return -p[1]; });
    var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys), l = Math.max.apply(null, xs) - x0, a = Math.max.apply(null, ys) - y0, e = 40 / Math.max(l, a);
    var pts = xs.map(function (x, i) { return [(4 + (40 - l * e) / 2 + (x - x0) * e).toFixed(1), (4 + (40 - a * e) / 2 + (ys[i] - y0) * e).toFixed(1)]; });
    return '<svg class="e8-lado" viewBox="0 0 48 48" aria-hidden="true"><path d="M' + pts.map(function (p) { return p.join(" "); }).join("L") + 'Z"/>' +
      (nos && pts.length < 16 ? pts.slice(0, -1).map(function (p) { return '<rect x="' + (p[0] - 1.8) + '" y="' + (p[1] - 1.8) + '" width="3.6" height="3.6"/>'; }).join("") : "") + "</svg>";
  }
  function lajes(ca, base) {   // o coeficiente como lajes do tamanho do terreno: a cheia não se paga
    var n = Math.ceil(ca - .001), h = "";
    if (!n || n > 8) return "";
    for (var i = n - 1; i >= 0; i--) {
      var f = Math.min(1, ca - i), y = 4 + (n - 1 - i) * 11, w = 78 * f;
      h += '<path class="' + (i < base ? "cheia" : "") + '" d="M' + 4 + " " + (y + 9) + "h" + w.toFixed(1) + "l16 -7h-" + w.toFixed(1) + 'z"/>';
    }
    return '<svg class="e8-lajes" viewBox="0 0 102 ' + (n * 11 + 8) + '" style="height:' + (n * 11 + 8) + 'px" aria-hidden="true">' + h + "</svg>";
  }
  function arcoSol() {   // altura do sol ao meio-dia na latitude do lote: o arco baixo é junho, o alto é dezembro
    function arco(decl, cls) {
      var h = (90 - Math.abs(LAT - decl)) * Math.PI / 180, r = 100, a = Math.sin(h) * 46;
      return '<path class="' + cls + '" d="M' + (110 - r) + " 54A" + r + " " + a.toFixed(1) + " 0 0 1 " + (110 + r) + ' 54"/><circle class="' + cls + '" cx="110" cy="' + (54 - a).toFixed(1) + '" r="4.5"/>';
    }
    return '<svg class="e8-arco" viewBox="0 0 220 62" aria-hidden="true"><path class="chao" d="M2 54H218"/>' + arco(23.44, "jun") + arco(-23.44, "dez") + '<path class="casa" d="M99 54V42l11-8 11 8v12"/></svg>' +
      '<span class="e8-pes"><span class="jun">junho: sol baixo</span><span class="dez">dezembro: sol alto</span></span>';
  }

  /* ---------- o que cada balão diz para quem olha ----------
     n número, c número curto (balão apagado), s apoio, v desenho, l desenho ao lado, d frase que abre com o mouse; sm e vm: apoio e desenho no celular */
  function protecoes() {
    var P = ["Federal", "Estadual", "Municipal"].map(function (n) { return [n, cel("Proteção " + n.toLowerCase()) || "Não verificado"]; });
    var sim = P.filter(function (p) { return /^Sim/.test(p[1]); }), nao = P.every(function (p) { return /^Não$/.test(p[1]); });
    return { sim: sim.length, nao: nao, v: '<span class="e8-prot">' + P.map(function (p) { return '<span class="' + (/^Sim/.test(p[1]) ? "sim" : "") + '"><i aria-hidden="true"></i>' + p[0] + ": " + esc(p[1].toLowerCase()) + "</span>"; }).join("") + "</span>" };
  }
  var FALA = {
    lei: function (q) {
      var lei = G.lei(), r = { n: "Zona " + lei.n, s: G.areaTxt ? "terreno de " + G.areaTxt : "", l: contorno(), vm: contorno(), d: "O que pode construir: coeficientes, afastamentos, altura e proteções, com a fonte." };
      if (q === "comprar") {
        var p = protecoes();
        return { n: p.sim ? "Proteção cultural" : p.nao ? "Sem registro de proteção" : "Proteção não verificada", s: "", v: p.v, d: p.sim ? "Regras próprias de altura, recuos e fachada valem acima da regra geral." : "Patrimônio cultural, conforme o cadastro. Veja também o resto da lei do lote." };
      }
      if (q === "arquiteto") {
        var fr = cel("Afastamento frontal"), pat = "";
        [].forEach.call(ficha.querySelectorAll(".cel-aviso"), function (c) { var m = /patrimônio cultural.*?fixa\s+([\d.,]+)\s*m\b/.exec(c.textContent.replace(/\s+/g, " ")); if (m) pat = m[1] + " m"; });
        r.s = "regra geral" + (cel("ADEs incidentes") || protecoes().sim ? ": ADE e proteção cultural podem mudar" : " da zona");
        var ca = ["Coeficiente", G.caB ? G.caB + (G.caM && G.caM !== G.caB ? " a " + G.caM : "") : ""], to = ["Ocupação", cel("Ocupação máx. (TO)")];
        r.sm = "regra geral"; r.vm = tabela([ca, to]);
        r.v = tabela([ca, ["Ocupação máxima", to[1]], ["Permeável, mínimo", cel("Permeabilidade mín. (TP)")],
          ["Afastamento frontal", /:/.test(fr) ? "muda por frente" : fr], ["Altura na divisa", cel("Altura máx. na divisa")], ["Altura pelo patrimônio", pat], ["Limite aeronáutico", cel("Limite aeronáutico (CINDACTA)")]]);
        r.d = "Laterais e fundos dependem da altura pretendida.";
      }
      if (q === "estudante") { r.s = "a sigla que define quanto e como se constrói aqui"; r.d = "Cada termo da ficha vem com o artigo da lei de onde saiu."; }
      return r;
    },
    estudar: function (q) {
      var e = G.estudar(), b = G.basico, x = G.maximo, dois = b && x > b, cM = parseFloat(String(G.caM).replace(",", ".")), cB = parseFloat(String(G.caB).replace(",", "."));
      var semMax = b && !x && cM > cB;   // há coeficiente máximo, mas a ficha não fecha o potencial dele neste lote
      var r = { n: e.n, c: dois ? "Até " + n0(x) + "\u00a0m² em teoria" : e.n, s: dois ? "de construção em teoria" : e.s + (semMax ? "; o máximo não foi verificado" : ""), v: barra(b, x), vm: barra(b, x), sm: dois ? "em teoria; acima de " + n0(b) + " é pago" : "", d: "Quantos m² e andares cabem de fato, onde bate sol e de onde vem o vento." };
      if (q === "morar") return { n: "Sol e vento", s: "", v: arcoSol(), d: "A sombra dos vizinhos no lote, hora a hora, e de onde vem o vento." };
      if (q === "comprar") { r.s = dois ? "de construção em teoria; o que passa do básico é potencial pago" : r.s; r.d = "Potencial não é projeto: recuos, altura e proteções podem reduzir. Os estudos testam."; }
      if (q === "arquiteto") { r.d = "Volume com os afastamentos na altura que você escolher, planta, sol e vento."; }
      if (q === "estudante" && cB && dois && cM > cB) return { n: G.caM.replace(/,0$/, "") + " × o terreno", s: "É o coeficiente máximo: cada laje vale um terreno. A cheia não se paga, as outras sim.", sm: "no máximo; só a laje cheia não se paga", v: lajes(cM, cB), vm: lajes(cM, cB), d: "Em teoria: recuos, altura e proteções decidem o que cabe. Teste no estudo." };
      return r;
    },
    transporte: function (q) {
      var T = D.transporte; if (T === undefined) return null; if (!T) return { n: "Não verificado", s: "" };
      var linhas = T.linhas ? T.linhas + (T.linhas === 1 ? " linha" : " linhas") + " a até 6 min a pé" : "", d = "Linhas de ônibus e metrô perto, para onde vão e quanto tempo leva.";
      if (!T.praca) return { n: linhas || "Não verificado", s: "", d: d };
      var r = { n: T.praca.min + " min", c: "Praça Sete a " + T.praca.min + " min", s: T.comoPraca + (linhas ? " · " + linhas : ""), v: pontos(T.praca.min), sm: T.comoPraca, vm: pontos(T.praca.min), d: d };
      if (q === "morar") {
        var outros = T.destinos.filter(function (x) { return x !== T.praca; }).slice(0, 3);
        r.s = T.comoPraca + (linhas ? " · " + linhas : "");
        if (outros.length) r.v = tempos([["Praça Sete", T.praca.min]].concat(outros.map(function (x) { return [x.n.replace(/^Estação /, "Est. "), x.min]; })));
        r.d = "Tempo no pico da manhã, ou a pé quando é mais rápido. Veja os pontos e as linhas perto.";
      }
      return r;
    },
    entorno: function (q) {
      var E = D.entorno; if (E === undefined) return null; if (!E) return { n: "Não verificado", s: "" };
      var tem = [["Escola", E.escola], ["Saúde", E.saude], ["Praça", E.praca]].filter(function (p) { return p[1] != null; }), d = "Escolas, saúde, praças, parques e obras aprovadas, a pé.";
      if (!tem.length) return { n: "Não verificado", s: "", d: d };
      var r = { n: tem[0][0] + " a " + tem[0][1] + " min", s: tem.slice(1).map(function (p) { return p[0].toLowerCase() + " a " + p[1] + " min"; }).join(" · "), v: pontos(tem[0][1]), d: d };
      if (q === "morar") { r.s = "o mais perto de cada um, a pé"; r.v = tempos(tem); r.sm = "a pé"; r.vm = tempos(tem); }
      if (q === "estudante") {
        var N = { escola: "Escolas", saude: "Saúde", praca: "Praças", cultura: "Cultura", social: "Social" }, ks = Object.keys(N).filter(function (k) { return E.cont[k]; }), n = ks.reduce(function (a, k) { return a + E.cont[k]; }, 0);
        if (n) { r.c = r.n; r.n = n + (n === 1 ? " lugar" : " lugares") + " perto"; r.s = "a até 10 min a pé"; var cx = ks.map(function (k) { return "<span><b>" + E.cont[k] + "</b><u>" + N[k] + "</u></span>"; }); r.v = '<span class="e8-conta">' + cx.join("") + "</span>"; r.vm = '<span class="e8-conta">' + cx.slice(0, 3).join("") + "</span>"; r.d = "Um começo para o diagnóstico do entorno. Vá ao lugar e confira."; }
      }
      return r;
    },
    levar: function (q) {
      var l = G.levar(), r = { n: l.n, c: l.n === "DXF" ? "Lote em DXF" : l.n, s: l.s, l: contorno(true), d: l.l };
      if (q === "arquiteto" && l.n === "DXF") r.s = "o lote para o CAD" + (G.testada ? ", testada de " + G.testada : "");
      if (q === "estudante" && l.n === "DXF") r.s = "o lote no CAD, para começar a prancha";
      return r;
    },
    mercado: function (q) {
      var M = D.mercado; if (M === undefined) return null;
      var d = "Quanto a Prefeitura considerou por m² nas compras da região. Não é o preço do lote.";
      if (!M || !M.mediana) return { n: "Não verificado", s: (M && M.bairro) || G.bairro, d: d };
      var r = { n: "R$ " + n0(M.mediana) + "/m²", s: M.bairro + " · m² " + M.tipo + ", mediana do ITBI", sc: "m² " + M.tipo.replace("construído, em", "de") + ", mediana do bairro", d: d };
      r.sm = r.sc;
      if (q === "comprar") { r.v = anos(M); r.s = M.bairro + " · m² " + M.tipo + ", mediana de " + n0(M.n) + " compras (ITBI)"; }
      return r;
    }
  };
  function tamanho(k) { return QUEM[quem].tam[k]; }
  function preencher(k) {
    var b = balao[k]; if (!b) return;
    var f = FALA[k](quem), t = tamanho(k), cur = noEstreito(), i = ITENS.map(function (x) { return x.k; }).indexOf(k), topoCel = cur && QUEM[quem].cel.indexOf(k) < 2;
    if (cur) t = topoCel ? (t === "g" ? "g" : "m") : "p";
    b.className = b.className.replace(/ ?\b(tg|tm|tp|fraco|esperando)\b/g, "") + " t" + t + (tamanho(k) === "p" ? " fraco" : "") + (f ? "" : " esperando");
    if (traco[k]) traco[k].forEach(function (x) { x.classList.toggle("fraco", tamanho(k) === "p"); });
    f = f || { n: "", s: "", d: "" };
    var p = t === "p", sub = p ? (k === "mercado" ? f.sc || f.s : "") : cur && f.sm || f.s, des = p ? "" : cur ? f.vm : f.v;
    b._f = f;
    b.querySelector(".e8-corpo").innerHTML = (k === "mercado" && !p && !cur ? '<span class="e8-do">Sobre o bairro, não o lote</span>' : "") + (p ? "" : f.l || "") +
      '<span class="e8-tit">' + icone(k) + "<b>" + esc(ITENS[i].t) + '</b></span><strong class="e8-num">' + esc(p ? f.c || f.n : f.n) + "</strong>" +
      (sub ? '<span class="e8-sub">' + esc(sub) + "</span>" : "") + (des ? '<span class="e8-des">' + des + "</span>" : "");
    b.querySelector(".e8-mais").innerHTML = "<em>" + esc((p && k !== "mercado" && f.s && f.s !== sub ? f.s + ". " : "") + (f.d || "")) + "</em><i>Abrir →</i>";
  }
  function chegou(k, v) { D[k] = v; if (el) { preencher(k); arrumar(); seguir(600); } }
  function buscarFatos() {
    [["transporte", G.transporte], ["entorno", G.entorno], ["mercado", G.mercado]].forEach(function (p) { p[1]().then(function (v) { chegou(p[0], v); }).catch(function () { chegou(p[0], null); }); });
  }

  /* ---------- a tela ---------- */
  function montar() {
    el = document.createElement("div"); el.className = "e8";
    svg = document.createElementNS(NS, "svg"); svg.setAttribute("class", "e8-tracos"); svg.setAttribute("aria-hidden", "true");
    el.appendChild(svg);
    anel = document.createElement("div"); anel.className = "e8-anel"; anel.setAttribute("aria-hidden", "true"); el.appendChild(anel);

    var topo = document.createElement("div"); topo.className = "e8-topo";
    var end = mapaEl.getAttribute("data-endereco") || "", meta = document.getElementById("ficha-meta"), bairro = meta && meta.dataset.bairro;
    topo.innerHTML = '<h2 class="e8-end"><small>Seu lote</small><span>' + esc(end || "Ponto pesquisado") + (bairro ? " · " + esc(bairro) : "") + '</span></h2>' +
      '<button type="button" class="e8-outro" aria-expanded="false">Outro lote</button>' +
      '<form class="e8-busca" hidden><input type="text" name="q" aria-label="Endereço ou índice cadastral" placeholder="Endereço ou índice cadastral" autocomplete="off" enterkeyhint="search"><button type="submit">Consultar</button><button type="button" class="e8-fecha" aria-label="Fechar a busca">×</button></form>';
    el.appendChild(topo);
    ligarBusca(topo);
    el.insertAdjacentHTML("beforeend", G.avisoHTML("e8-ressalva"));

    var nav = document.createElement("div"); nav.className = "e8-baloes";
    ITENS.forEach(function (it, i) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "e8-balao e8-" + it.k; b.style.setProperty("--i", i);
      b.innerHTML = '<span class="e8-miolo"><span class="e8-corpo"></span><span class="e8-mais"></span></span>';
      b.addEventListener("click", function (e) {
        /* no toque o primeiro toque só mostra; o segundo (ou "Abrir") entra. No celular a descrição vem numa folha embaixo. */
        if (noEstreito()) return abrirFolha(it);
        if (toque() && !b.classList.contains("aberto")) { marcar(it.k); e.preventDefault(); return; }
        ir(it.k);
      });
      b.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse" && !noEstreito()) marcar(it.k); });
      b.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse" && aberto === it.k) marcar(null); });
      b.addEventListener("focus", function () { if (!noEstreito() && b.matches(":focus-visible")) marcar(it.k); });
      b.addEventListener("blur", function () { if (aberto === it.k && !toque()) marcar(null); });
      balao[it.k] = b; nav.appendChild(b);
      if (it.k !== "mercado") {
        var p = document.createElementNS(NS, "path"); p.setAttribute("class", "e8-traco"); p.setAttribute("pathLength", "1"); p.style.setProperty("--i", i);
        var c = document.createElementNS(NS, "circle"); c.setAttribute("class", "e8-ponta"); c.setAttribute("r", "3.5"); c.style.setProperty("--i", i);
        svg.appendChild(p); svg.appendChild(c); traco[it.k] = [p, c];
      }
    });
    el.appendChild(nav);
    montarChave();

    folha = document.createElement("div"); folha.className = "e8-folha"; folha.setAttribute("role", "dialog"); folha.inert = true;
    el.appendChild(folha);
    el.addEventListener("click", function (e) { if (!e.target.closest(".e8-balao, .e8-folha")) { marcar(null); fecharFolha(); } });
    el.addEventListener("keydown", function (e) { if (e.key === "Escape") { marcar(null); fecharFolha(); } });
    document.body.appendChild(el);
    el.classList.add("parado");
    ITENS.forEach(function (it) { preencher(it.k); });
    medirAviso(); arrumar(); void el.offsetWidth;
    el.classList.remove("parado");
  }

  /* ---------- a chave de quem olha ---------- */
  function montarChave() {
    chave = document.createElement("div"); chave.className = "e8-quem";
    chave.innerHTML = '<p aria-live="polite"><span></span></p><div role="group" aria-label="Quem está olhando"><i aria-hidden="true"></i>' + Object.keys(QUEM).map(function (k) {
      return '<button type="button" data-quem="' + k + '"><span class="e8-l">' + QUEM[k].t + '</span><span class="e8-c">' + QUEM[k].c + "</span></button>"; }).join("") + "</div>";
    chave.addEventListener("click", function (e) { var b = e.target.closest("[data-quem]"); if (b) trocar(b.dataset.quem); });
    el.appendChild(chave); marcarChave();
  }
  function marcarChave() {
    var b = null, i = chave.querySelector("i");
    [].forEach.call(chave.querySelectorAll("[data-quem]"), function (x) { var on = x.dataset.quem === quem; x.setAttribute("aria-pressed", on); if (on) b = x; });
    chave.querySelector("p span").textContent = QUEM[quem].q;
    i.style.width = b.offsetWidth + "px"; i.style.transform = "translateX(" + b.offsetLeft + "px)";
  }
  function trocar(k) {
    if (k === quem || saindo || !el) return;
    quem = k; try { sessionStorage.setItem("gab-quem", k); } catch (e) {}
    marcar(null); fecharFolha();
    var vez = ++trocas;
    el.classList.add("trocando"); marcarChave();      // o texto some, os balões andam já com o novo tamanho, o texto novo aparece
    setTimeout(function () {
      if (!el || vez !== trocas) return;
      ITENS.forEach(function (it) { preencher(it.k); });
      arrumar(); seguir(800); enquadrar(true);
      setTimeout(function () { if (el && vez === trocas) el.classList.remove("trocando"); }, 260);
    }, 170);
  }

  function marcar(k) {
    aberto = k;
    Object.keys(balao).forEach(function (x) { balao[x].classList.toggle("aberto", x === k); });
    Object.keys(traco).forEach(function (x) { traco[x].forEach(function (e) { e.classList.toggle("aceso", x === k); }); });
    if (el && !noEstreito()) { arrumar(); seguir(450); }
  }
  function abrirFolha(it) {
    marcar(it.k);
    var f = balao[it.k]._f || {};
    folha.setAttribute("aria-label", it.t);
    folha.innerHTML = '<span class="e8-tit">' + icone(it.k) + "<b>" + esc(it.t) + "</b></span>" + (it.k === "mercado" ? '<span class="e8-do">Sobre o bairro, não o lote</span>' : "") +
      (f.n ? '<strong class="e8-num">' + esc(f.n) + "</strong>" : "") + (f.s ? '<span class="e8-sub">' + esc(f.s) + "</span>" : "") + (f.v ? '<span class="e8-des">' + f.v + "</span>" : "") +
      "<em>" + esc(f.d || "") + '</em><span class="e8-folha-bts"><button type="button" class="e8-nao">Voltar</button><button type="button" class="e8-sim">Abrir →</button></span>';
    folha.querySelector(".e8-nao").addEventListener("click", function () { marcar(null); fecharFolha(); });
    folha.querySelector(".e8-sim").addEventListener("click", function () { ir(it.k); });
    folha.inert = false; folha.classList.add("on");
  }
  function fecharFolha() { if (folha) { folha.classList.remove("on"); folha.inert = true; } }

  function ligarBusca(topo) {
    var bt = topo.querySelector(".e8-outro"), form = topo.querySelector(".e8-busca"), campo = form.querySelector("input");
    function ver(on) { form.hidden = !on; topo.classList.toggle("buscando", on); bt.setAttribute("aria-expanded", on); if (on) campo.focus(); }
    bt.addEventListener("click", function () { ver(true); });
    form.querySelector(".e8-fecha").addEventListener("click", function () { ver(false); bt.focus(); });
    form.addEventListener("keydown", function (e) { if (e.key === "Escape") { ver(false); bt.focus(); } });
    /* usa o formulário de sempre do site (o aviso de carregamento e o envio são os dele) */
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = campo.value.trim(), f = document.getElementById("form-busca");
      if (!v || !f) return campo.focus();
      var indice = /^\d{3}\s?\d{3}\s?[A-Z]?\s?\d/i.test(v);
      document.getElementById("campo-modo").value = indice ? "indice" : "endereco";
      document.getElementById("campo-endereco").value = indice ? "" : v;
      document.getElementById("campo-indice").value = indice ? v : "";
      if (f.requestSubmit) f.requestSubmit(); else f.submit();
    });
  }

  /* ---------- lugares e traços ---------- */
  function caixa() { return { w: el.clientWidth, h: el.clientHeight }; }
  function centro() {   // onde o lote deve ficar, em pixels da área do mapa
    var c = caixa();
    return { x: c.w / 2, y: Math.round(noEstreito() ? (area.cima + area.baixo) / 2 : c.h * .46) };
  }
  /* o lugar e o tamanho de cada balão; o CSS faz a viagem. O miolo tem largura fixa, então a altura final já se sabe antes de andar */
  function por(b, x, y, w, h) {
    b.style.setProperty("--x", Math.round(x) + "px"); b.style.setProperty("--y", Math.round(y) + "px");
    b.style.width = w + "px"; b.style.height = Math.round(h) + "px"; b._y = y; b._h = h;
  }
  function alto(b, w, tudo) {
    b.firstChild.style.width = w - 4 + "px";
    return b.querySelector(".e8-corpo").offsetHeight + (tudo ? b.querySelector(".e8-mais").offsetHeight : 0) + 4;
  }
  function arrumar() {
    if (!el) return;
    var c = caixa(), Q = QUEM[quem];
    if (noEstreito()) {
      var w = Math.floor((c.w - 24) / 2), y = el.querySelector(".e8-topo").offsetHeight + 12 + (parseFloat(el.style.getPropertyValue("--e8-av")) || 0), pe = c.h - chave.offsetHeight - 30;
      function linha(ks, y, debaixo) {
        var h = Math.max(alto(balao[ks[0]], w), alto(balao[ks[1]], w)); if (debaixo) y -= h;
        por(balao[ks[0]], 8, y, w, h); por(balao[ks[1]], c.w - 8 - w, y, w, h); return debaixo ? y : y + h;
      }
      area.cima = linha(Q.cel.slice(0, 2), y);
      area.baixo = linha(Q.cel.slice(2, 4), linha(Q.cel.slice(4), pe, true) - 8, true);
      return;
    }
    var larg = Math.round(Math.max(224, Math.min(300, c.w * .205))), fora = Math.round(Math.min(56, c.w * .032)), teto = 18, chao = c.h - 26;
    var cols = [Q.esq, Q.dir].map(function (ks) {
      var ws = ks.map(function (k) { return tamanho(k) === "p" ? Math.round(larg * .8) : larg; }), hs = ks.map(function (k, i) { return alto(balao[k], ws[i]); });
      return { ks: ks, ws: ws, hs: hs, soma: hs.reduce(function (a, b) { return a + b; }, 0) };
    });
    /* as duas colunas começam na mesma altura e têm o mesmo respiro: quem manda é a mais alta */
    var maior = Math.max(cols[0].soma, cols[1].soma), vao = Math.max(10, Math.min(46, (chao - teto - maior) / 4)), topo = Math.max(teto, c.h * .47 - (maior + vao * 2) / 2);
    cols.forEach(function (C, lado) {
      var ks = C.ks, ws = C.ws, hs = C.hs, y = topo;
      ks.forEach(function (k, i) {
        var h = hs[i], yy = y;
        if (aberto === k) { h = alto(balao[k], ws[i], true); yy = Math.max(teto, Math.min(y, chao + 14 - h)); }
        por(balao[k], lado ? c.w - fora - ws[i] : fora, yy, ws[i], h);
        balao[k].style.setProperty("--dx", (lado ? -60 : 60) + "px");
        y += hs[i] + vao;
      });
    });
  }
  /* enquanto os balões andam, os traços vão junto */
  var ate = 0, rodando = false;
  function seguir(ms) {
    ate = Math.max(ate, performance.now() + ms);
    if (rodando) return; rodando = true;
    requestAnimationFrame(function passo() { desenhar(); if (el && performance.now() < ate) requestAnimationFrame(passo); else { rodando = false; desenhar(); } });
  }
  var pendente = 0;
  function desenharJa() { if (!pendente && el) pendente = requestAnimationFrame(function () { pendente = 0; desenhar(); }); }
  function desenhar() {
    if (!el || !ativa) return;
    var m = mapa(), o = centro();
    if (m && lote) { var p = m.project(lote); if (isFinite(p.x) && Math.abs(p.x - o.x) < 140 && Math.abs(p.y - o.y) < 140) o = { x: p.x, y: p.y }; }
    anel.style.left = o.x + "px"; anel.style.top = o.y + "px";
    /* anel e traços só com o mapa de verdade à vista (mapa.js põe "mapa-real"): antes disso a imagem está atrasada em relação à câmera e eles caem fora do lote */
    if (m && (mapaEl.classList.contains("mapa-real") || m.isStyleLoaded())) el.classList.add("mapa-ok");
    var cel_ = noEstreito(), R = cel_ ? 40 : 58, base = el.getBoundingClientRect(), ordem = QUEM[quem].cel;
    Object.keys(traco).forEach(function (k) {
      var r = balao[k].getBoundingClientRect(), l = r.left - base.left, t = r.top - base.top, w = r.width, h = r.height, x, y, d;
      /* o traço sai do anel do lote e chega na beirada do balão que olha para ele; no fim um trecho reto, como em prancha */
      if (cel_) { var emCima = t < o.y; x = l + w / 2; y = emCima ? t + h : t; }
      else { x = l + w / 2 < o.x ? l + w : l; y = t + Math.min(h / 2, balao[k].classList.contains("tg") ? 78 : 34); }
      var dx = x - o.x, dy = y - o.y, n = Math.hypot(dx, dy) || 1, ax = o.x + dx / n * R, ay = o.y + dy / n * R;
      if (cel_) d = ordem.indexOf(k) > 3 ? "" : "M" + ax + " " + ay + "L" + x + " " + (y + (t < o.y ? 14 : -14)) + "L" + x + " " + y;   // a última fila fica atrás da outra: sem traço
      else d = "M" + ax + " " + ay + "L" + (x + (dx < 0 ? 40 : -40)) + " " + y + "L" + x + " " + y;
      traco[k][0].setAttribute("d", d);
      traco[k][1].setAttribute("cx", x); traco[k][1].setAttribute("cy", y);
      traco[k][1].style.display = d ? "" : "none";
    });
  }

  /* ---------- o mapa ---------- */
  function mapa() { return window.GabaritoMapa || null; }
  function prontoParaTomar() {   // não interrompe a descida da chegada nem o voo de volta das abas
    return !html.classList.contains("chegando") && !mapaEl.classList.contains("chegada") && !mapaEl.classList.contains("chegada-fim") &&
      !mapaEl.classList.contains("voando") && !window.gabTrocando && !html.classList.contains("lado");
  }
  /* o mapa.js refaz a câmera dele quando termina de carregar: se o lote saiu do lugar sem ninguém mexer, volta (poucas vezes) */
  var alvoZoom = null, voltas = 0, mexeu = false;
  ["pointerdown", "wheel"].forEach(function (e) { mapaEl.addEventListener(e, function () { mexeu = true; }, { passive: true }); });
  function vigiar() {
    if (!ativa || saindo || !el) return;
    desenharJa();
    var m = mapa(); if (!m || !lote || mexeu || alvoZoom === null || voltas > 7 || m.isMoving()) return;
    var p = m.project(lote), o = centro();
    if (Math.abs(m.getZoom() - alvoZoom) > .25 || Math.hypot(p.x - o.x, p.y - o.y) > 40) { voltas++; enquadrar(); }
  }
  function enquadrar(suave) {
    var m = mapa(); if (!ativa || saindo || !m) return;
    if (ouvindo !== m) { ouvindo = m; m.on("moveend", vigiar); m.on("idle", vigiar); }
    if (!pose) { var c = m.getCenter(); pose = { center: [c.lng, c.lat], zoom: m.getZoom(), padding: m.getPadding() }; }
    if (loteZoom === null) loteZoom = pose.zoom + (noEstreito() ? 0 : 0.35);
    try {
      m.resize();
      var o = centro(), h = caixa().h, d = 2 * o.y - h;
      /* lote enorme: afasta até caber no miolo entre os balões */
      var miolo = noEstreito() ? Math.max(120, area.baixo - area.cima) : h * .55;
      var cabe = G.zoomCabe(m, caixa().w * (noEstreito() ? 1 : .5), miolo);
      if (cabe < 16) { if (pose.min == null) pose.min = m.getMinZoom(); m.setMinZoom(11); }
      var alvo = { center: lote || pose.center, zoom: Math.min(loteZoom, cabe), padding: { top: Math.max(0, d), bottom: Math.max(0, -d), left: 0, right: 0 } };
      alvoZoom = alvo.zoom;
      if (!suave) m.jumpTo(alvo); else if (noEstreito()) { alvo.duration = 550; m.easeTo(alvo); seguir(700); }   // só no celular o meio livre muda de lugar
    } catch (e) {}
    desenharJa();
  }
  function buscarLote() {
    fetch("/consulta/mapa?lat=" + LAT.toFixed(6) + "&lon=" + LON.toFixed(6)).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) {
      var f = (d.features || []).filter(function (x) { return x.properties.papel === "lote"; })[0];
      if (!f) { lote = [LON, LAT]; return enquadrar(); }
      var a = [Infinity, Infinity, -Infinity, -Infinity];
      (function anda(c) { if (typeof c[0] === "number") { a[0] = Math.min(a[0], c[0]); a[1] = Math.min(a[1], c[1]); a[2] = Math.max(a[2], c[0]); a[3] = Math.max(a[3], c[1]); } else c.forEach(anda); })(f.geometry.coordinates);
      var g = f.geometry, aneis = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (p) { return p[0]; });
      forma = aneis.sort(function (p, q) { return q.length - p.length; })[0];
      if (el) { preencher("lei"); preencher("levar"); arrumar(); }
      lote = [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2]; enquadrar();
    }).catch(function () { lote = [LON, LAT]; enquadrar(); });
  }

  /* no celular a ressalva fica em cima dos balões: eles descem a altura dela (refeito quando a tela muda) */
  function medirAviso() {
    var av = el && el.querySelector(".e8-ressalva");
    if (el) el.style.setProperty("--e8-av", (av && noEstreito() ? av.offsetHeight + 4 : 0) + "px");
  }

  /* ---------- entrar e sair ---------- */
  function agendar(fn, ms) { agendados.push(setTimeout(fn, ms)); }
  function limparAgenda() { agendados.forEach(clearTimeout); agendados = []; clearTimeout(relogio); }
  function entrar() {
    if (ativa || (ficha.getAttribute("data-aba") || "inicio") !== "inicio") return;
    clearTimeout(relogio);
    if (!prontoParaTomar()) { relogio = setTimeout(entrar, 120); return; }
    ativa = true; saindo = false; mexeu = false; voltas = 0; alvoZoom = null;
    var m = mapa();
    pose = null;
    if (m) { var c = m.getCenter(); pose = { center: [c.lng, c.lat], zoom: m.getZoom(), padding: m.getPadding() }; }
    window.scrollTo(0, 0);
    html.classList.add("e8-on");
    montar();
    enquadrar(); seguir(1500);
    requestAnimationFrame(function () { requestAnimationFrame(function () { if (el) el.classList.add("visivel"); }); });
    /* o mapa pode chegar depois, ou outra aba ainda estar devolvendo a câmera dela */
    [250, 900, 1800, 3500, 6000].forEach(function (ms) { agendar(function () { if (!mexeu) enquadrar(); }, ms); });
    agendar(function espera() { if (!mapa()) return agendar(espera, 400); if (!ouvindo) enquadrar(); }, 400);
  }
  function sair() {
    limparAgenda();
    if (!ativa) return;
    ativa = false; aberto = null;
    if (el) el.remove();
    el = null; balao = {}; traco = {}; folha = null; chave = null; trocas++;
    html.classList.remove("e8-on");
    var m = mapa();
    if (m) try {
      m.resize();
      if (pose && pose.min != null) m.setMinZoom(pose.min);
      if (pose) m.jumpTo({ center: pose.center, zoom: pose.zoom, padding: pose.padding });
      window.dispatchEvent(new Event("resize"));   // mapa.js refaz a margem da faixa com a caixa já no lugar normal
    } catch (e) {}
  }
  function ir(k) {
    var b = ficha.querySelector('.abas [data-aba="' + k + '"]');
    if (!b || saindo) return;
    saindo = true; limparAgenda();
    el.classList.remove("visivel"); el.classList.add("saindo");
    setTimeout(function () {
      saindo = false;
      sair();                 // primeiro a página volta ao normal, depois a aba: o v2.js mede a caixa do mapa
      b.click();
      [document.querySelector(".consulta-topo")].forEach(function (x) { if (x && x.animate) x.animate([{ opacity: .25 }, { opacity: 1 }], { duration: 380, easing: "ease" }); });
    }, 220);
  }

  new MutationObserver(function () {
    if ((ficha.getAttribute("data-aba") || "inicio") === "inicio") { clearTimeout(relogio); relogio = setTimeout(entrar, 30); }
    else sair();
  }).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  window.addEventListener("resize", function () {
    if (!ativa || saindo) return;
    clearTimeout(window._e8r); window._e8r = setTimeout(function () { marcar(null); fecharFolha(); loteZoom = null; ITENS.forEach(function (it) { preencher(it.k); }); medirAviso(); marcarChave(); arrumar(); enquadrar(); seguir(700); }, 120);
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted && ativa) { sair(); entrar(); } });

  buscarFatos(); buscarLote(); entrar();
  /* as letras do site chegam depois: as alturas mudam um pouco */
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (el) { medirAviso(); marcarChave(); arrumar(); seguir(600); } });
})();
