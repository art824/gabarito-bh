/* Rodada de 26/12: ajustes da aba "A lei". O sol tem aba própria; baixar mora na aba Baixar. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha");
  if (!ficha || !ficha.querySelector(".abas")) return;
  function ir(item) {
    var aba = ficha.querySelector('.abas [data-aba="levar"]'), alvo = ficha.querySelector('[data-painel="' + item + '"]');
    if (aba) aba.click();
    var seletor = ficha.querySelector('[data-levar="' + item + '"]');
    if (seletor) seletor.click();
    if (!alvo) return;
    setTimeout(function () {
      alvo.scrollIntoView({ behavior: "smooth", block: "nearest" });
      alvo.classList.add("apontado"); setTimeout(function () { alvo.classList.remove("apontado"); }, 1600);
    }, 700);
  }
  /* antes de quem abre as janelas antigas: na "A lei", pedir um arquivo leva para a aba Baixar, já no item certo */
  document.addEventListener("click", function (e) {
    if (!e.isTrusted || (ficha.getAttribute("data-aba") || "lei") !== "lei") return;
    var b = e.target.closest("#baixar-dxf, #baixar-dxf-mapa, [data-abre-3d]");
    if (!b || b.closest(".levar")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    ir(/baixar-dxf/.test(b.id) ? "dxf" : "entorno");
  }, true);
})();

/* vista lateral (Estudos e Baixar): ficha à esquerda, mapa à direita. Em tela estreita, desenho em cima e controles embaixo. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), mapa = document.getElementById("mapa-lote"), html = document.documentElement;
  if (!ficha || !mapa || !ficha.querySelector(".abas")) return;
  var largo = window.matchMedia("(min-width: 900px)");
  var solCaixa = null, solFeito = false, trocando = false, fazendo = false;
  function deLado(a) { return largo.matches && (a === "estudar" || a === "levar"); }
  function aba() { return ficha.getAttribute("data-aba") || "lei"; }

  function montarSol() {
    if (solFeito || aba() !== "estudar") return;
    var c = window.GabaritoCena, host = ficha.querySelector(":scope > .aba-estudar .estudo-painel");
    if (!c || !host) return;
    solFeito = true;
    host.innerHTML = '<div class="estudo-tipos" role="group" aria-label="Qual estudo"><button type="button" aria-pressed="true">Sol</button><button type="button" disabled>Vento <small>em breve</small></button></div>';
    solCaixa = document.createElement("div"); solCaixa.className = "sol-lado"; mapa.appendChild(solCaixa);
    if (!document.querySelector('link[data-v2-sol]')) { /* estilos do estudo já estão em style.css */ }
    function abrir() {
      var ctx = {}; Object.keys(c).forEach(function (k) { ctx[k] = c[k]; });
      ctx.embutido = { palco: solCaixa, painel: host };
      ctx.envelope = window.GabaritoEnvelope;
      window.GabaritoSol.abrir(ctx);
      var fim = document.createElement("button");
      fim.type = "button"; fim.className = "sol-btn estudo-ir-baixar"; fim.textContent = "Todos os downloads deste lote";
      fim.addEventListener("click", function () { ficha.querySelector('.abas [data-aba="levar"]').click(); });
      host.appendChild(fim);
    }
    if (window.GabaritoSol && window.GabaritoSol.abrir) return abrir();
    var s = document.createElement("script");
    s.src = (document.querySelector("[data-sol-js]") || { getAttribute: function () { return "/static/sol.js"; } }).getAttribute("data-sol-js");
    s.onload = abrir; s.onerror = function () { solFeito = false; host.textContent = "Não consegui carregar o estudo. Toque em Estudos de novo."; };
    document.head.appendChild(s);
  }

  function aplicar() {
    var a = aba(), antes = html.classList.contains("lado"), agora = deLado(a);
    if (agora && !antes) window.scrollTo(0, 0);
    html.classList.toggle("lado", agora);
    html.classList.toggle("no-estudo", a === "estudar");
    montarSol();
    if (antes !== agora) setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 60);
  }
  /* entre a ficha embaixo e a vista lateral: a tela inteira se apaga, o desenho é refeito por baixo e volta. Nada estica nem pula. */
  window.gabTroca = function (nova, fazer) {
    if (fazendo) return false;
    if (trocando) return true;
    if (deLado(aba()) === deLado(nova)) return false;
    trocando = true; html.classList.add("apagando");
    setTimeout(function () {
      var volta = !deLado(nova);
      /* voltando para a ficha embaixo, a caixa do mapa tem de estar no lugar ANTES de o Mercado medir onde desenhar */
      if (volta) { html.classList.remove("lado", "no-estudo"); window.scrollTo(0, 0); window.dispatchEvent(new Event("resize")); }
      setTimeout(function () {
        fazendo = true; fazer(); fazendo = false; aplicar(); window.scrollTo(0, 0);
        setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 80);
        setTimeout(function () { html.classList.remove("apagando"); trocando = false; }, volta ? 900 : 650);
      }, volta ? 250 : 0);
    }, 260);
    return true;
  };
  new MutationObserver(aplicar).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  document.addEventListener("gabarito-cena", montarSol);
  largo.addEventListener("change", aplicar);
  aplicar();
})();

/* aba Baixar: os quatro itens ficam abertos; o que se toca é o que aparece no mapa */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), caixa = ficha && ficha.querySelector(".levar");
  if (!caixa) return;
  caixa.classList.add("tudo-aberto");
  caixa.querySelectorAll("[data-painel]").forEach(function (p) {
    function mostrar() {
      if (p.classList.contains("ativo")) return;
      var b = caixa.querySelector('[data-levar="' + p.getAttribute("data-painel") + '"]');
      if (b) b.click();
    }
    p.addEventListener("pointerdown", mostrar, true); p.addEventListener("focusin", mostrar);
  });
  /* sombras: o arquivo se escolhe aqui e se ajusta no estudo */
  caixa.querySelectorAll("[data-sombra]").forEach(function (b) {
    b.addEventListener("click", function () {
      var tipo = b.getAttribute("data-sombra");
      ficha.querySelector('.abas [data-aba="estudar"]').click();
      var sol = ficha.querySelector(".estudo-tipos button"); if (sol && sol.getAttribute("aria-pressed") !== "true") sol.click();
      var nomes = { "1": "esta vista (PNG)", dia: "o dia: 9h, 12h e 15h", ano: "o ano: jun, mar, dez", video: "o vídeo do dia" };
      var tentativas = 0, t = setInterval(function () {
        var alvo = ficha.querySelector(tipo === "video" ? ".aba-estudar [data-video]" : '.aba-estudar [data-baixar="' + tipo + '"]');
        if (!alvo && ++tentativas < 60) return;
        clearInterval(t);
        if (!alvo) return;
        var host = ficha.querySelector(":scope > .aba-estudar .estudo-painel"), velho = host.querySelector(".baixar-fixo"), fixo = document.createElement("button");
        if (velho) velho.remove();
        fixo.type = "button"; fixo.className = "sol-btn sol-forte baixar-fixo"; fixo.textContent = "Baixar " + nomes[tipo];
        if (tipo === "video" && alvo.hidden) { fixo.textContent = "Este navegador não grava o vídeo"; fixo.disabled = true; }
        fixo.addEventListener("click", function () { alvo.click(); });
        host.appendChild(fixo);
      }, 250);
    });
  });
  /* 3D: o download ainda não abriu; o botão diz isso na hora, sem janela no meio */
  var tres = caixa.querySelector("[data-abre-3d]");
  if (tres) caixa.addEventListener("click", function (e) {
    if (window.GabaritoLiberado || e.target !== tres) return;
    e.stopPropagation();
    tres.textContent = "Em breve: o 3D ainda não baixa";
    setTimeout(function () { tres.textContent = "Baixar"; }, 2600);
  }, true);
})();

/* quem abre a página já em #levar: a vista lateral entra depois de o mapa ter sido medido, então a câmera é reposta quando ele fica pronto */
document.addEventListener("gabarito-cena", function () {
  if (document.documentElement.classList.contains("lado")) [900, 2600].forEach(function (ms) { setTimeout(function () { window.dispatchEvent(new Event("resize")); }, ms); });
});

/* Mercado como ficha que rola: os quatro assuntos abertos, um embaixo do outro, nas proporções da ficha da lei */
(function () {
  "use strict";
  var painel = document.querySelector(".ficha > .aba-mercado");
  if (!painel) return;
  var caixa = painel.querySelector(".mk"), dlg = painel.querySelector(".mk-dialogo");
  var alvo = document.createElement("div"); alvo.className = "mkf"; caixa.parentNode.insertBefore(alvo, caixa.nextSibling);
  var MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"], feito = "";
  function mes(a) { var p = String(a || "").split("-"); return p[1] ? MESES[+p[1] - 1] + "/" + p[0] : p[0]; }
  function n0(v) { return Math.round(v).toLocaleString("pt-BR"); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function cel(k, v, sub, cls) { return '<div class="cel ' + (cls || "") + '"><span class="k">' + k + '</span><span class="v vnum">' + v + "</span>" + (sub ? '<span class="sub">' + sub + "</span>" : "") + "</div>"; }
  function barras(linhas, fmt) {
    var max = Math.max.apply(null, linhas.map(function (l) { return l.v || 0; })) || 1;
    return '<ul class="mkf-barras">' + linhas.map(function (l) {
      return "<li" + (l.forte ? ' class="forte"' : "") + "><span>" + esc(l.nome) + '</span><i style="width:' + (l.v ? Math.max(1, 100 * l.v / max) : 0) + '%"></i><b>' + (l.v ? fmt(l.v) + (l.obs || "") : "sem número") + "</b></li>";
    }).join("") + "</ul>";
  }
  function secao(n, titulo, fonte, corpo) { return '<section class="fsec"><header class="fsec-cab"><span class="num">0' + n + "</span><h3>" + titulo + '</h3><span class="fonte mono">' + fonte + "</span></header>" + corpo + "</section>"; }
  function reais(v) { return "R$ " + n0(v); }
  function preco(M, t, nome, n) {
    var d = M.dados.tipos[t], b = d.bairro && d.bairro.r_m2, c = d.cidade.r_m2, per = mes(d.periodo[0]) + " a " + mes(d.periodo[1]), h = '<div class="celulas">';
    if (b && b.n) {
      var dif = Math.round((b.mediana / c.mediana - 1) * 100);
      h += cel("Mediana no bairro", reais(b.mediana) + " <i>/m²</i>", b.poucos_casos ? "Só " + n0(b.n) + " compras: pouco para concluir." : n0(b.n) + " compras, " + per, "cel-3");
      h += cel("Metade ficou entre", b.p25 ? reais(b.p25) + " e " + reais(b.p75) : "Não verificado", "", "cel-3");
      h += cel("Belo Horizonte", reais(c.mediana) + " <i>/m²</i>", dif ? "o bairro está " + Math.abs(dif) + "% " + (dif > 0 ? "acima" : "abaixo") : "o bairro está igual", "cel-3");
    } else {
      h += cel("Mediana no bairro", "Não verificado", b && b.concentrado ? "Um só endereço ou rua pesa demais nas compras." : "Menos de " + d.min_n + " compras de " + per + ".", "cel-3");
      h += cel("Belo Horizonte", reais(c.mediana) + " <i>/m²</i>", "Não vale como número deste bairro.", "cel-3");
    }
    h += "</div>";
    var viz = [M.meu].concat(M.viz).map(function (k) { var m = M.dados.mapa[t][k]; return { nome: M.nomeDe(k), v: m && !m[2] ? m[0] : null, forte: k === M.meu }; })
      .sort(function (a, b) { return (b.v || 0) - (a.v || 0); });
    var comNumero = viz.filter(function (l) { return l.v; });
    h += '<p class="mkf-sub">Bairro e vizinhos, R$ por m²</p>' + (comNumero.length ? barras(comNumero, reais) + (comNumero.length < viz.length ? '<p class="mkf-nota">' + (viz.length - comNumero.length) + " sem compras suficientes.</p>" : "") : '<p class="mkf-nota">Nenhum deles tem compras suficientes.</p>');
    var anos = [], a; for (a = d.desde; a <= 2026; a++) { var q = d.bairro && d.bairro.por_ano[a]; anos.push({ nome: a + (a === 2026 ? "*" : ""), v: q && q.n ? q.mediana : null, forte: true }); }
    if (anos.some(function (l) { return l.v; })) h += '<p class="mkf-sub">Ano a ano no bairro</p>' + barras(anos, reais);
    return secao(n, nome, "ITBI · PBH", h);
  }
  function obras(M) {
    var o = M.dados.obras;
    function lista(q) { var l = [], a; for (a = 2021; a <= 2026; a++) l.push({ nome: a + (a === 2026 ? "*" : ""), v: q && q[a] && q[a].n ? q[a].n : null, forte: true, obs: q && q[a] && q[a].n ? " · " + n0(q[a].unidades_residenciais || 0) + " unid." : "" }); return l; }
    return secao(4, "Obras no bairro", "PBH", '<p class="mkf-sub">Projetos novos aprovados (aprovado não quer dizer construído)</p>' + barras(lista(o.projetos), n0) +
      '<p class="mkf-sub">Habite-se: obras prontas</p>' + barras(lista(o.habitese), n0));
  }
  function pintar() {
    var M = window.GabaritoMercado;
    if (!M || !M.viz.length || feito === M.meu) return;
    feito = M.meu;
    var como = "";
    if (dlg) [].forEach.call(dlg.querySelectorAll("p"), function (p) { como += p.outerHTML; });
    alvo.innerHTML = '<div class="mkf-topo"><h2>' + esc(M.nomeDe(M.meu)) + "</h2><p>Números do bairro, não deste lote. São valores usados para o imposto de compra (ITBI), não preço de venda.</p><div class=\"celulas mkf-resumo\">" +
      [["terreno", "Terreno"], ["apartamento", "Apartamento"], ["casa", "Casa"]].map(function (t) { var b = M.dados.tipos[t[0]].bairro, r = b && b.r_m2; return cel(t[1], r && r.n ? reais(r.mediana) + " <i>/m²</i>" : "Não verificado", r && r.n ? n0(r.n) + " compras" : "poucas compras", "cel-2"); }).join("") + "</div></div>" +
      preco(M, "terreno", "Terreno", 1) + preco(M, "apartamento", "Apartamento", 2) + preco(M, "casa", "Casa", 3) + obras(M) +
      '<section class="fsec mkf-como"><h3>Como ler</h3>' + como + "<p>* 2026 incompleto. Sem correção da inflação.</p></section>";
  }
  document.addEventListener("gab:mercado-dados", pintar);
  pintar();
})();

/* Estudos: seletor Sol | Vento. O vento (vento.js) usa o lote e os vizinhos que o estudo de sol já montou. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), mapa = document.getElementById("mapa-lote");
  if (!ficha || !mapa) return;
  var aqui = document.currentScript.src, caixa = null, painel = null, estudo = null, carregando = false;
  function arq(n) { return aqui.replace(/v2\.js.*$/, n); }
  function ligar() {
    var host = ficha.querySelector(":scope > .aba-estudar .estudo-painel"), tipos = host && host.querySelector(".estudo-tipos");
    if (!tipos || !window.GabaritoBlocos) return;
    var b = tipos.querySelectorAll("button");
    if (!b[1].disabled) return;
    b[1].disabled = false; b[1].textContent = "Vento";
    function escolher(vento) {
      b[0].setAttribute("aria-pressed", !vento); b[1].setAttribute("aria-pressed", vento);
      host.classList.toggle("so-vento", vento); mapa.classList.toggle("com-vento", vento);
      if (vento) montar(host);
      else window.dispatchEvent(new Event("resize"));
    }
    b[0].addEventListener("click", function () { escolher(false); });
    b[1].addEventListener("click", function () { escolher(true); try { if (window.gtag) window.gtag("event", "vento_aberto"); } catch (e) {} });
  }
  function montar(host) {
    if (estudo || carregando) return;
    carregando = true;
    painel = document.createElement("div"); painel.className = "vento-painel"; painel.textContent = "Lendo os dados de vento…"; host.appendChild(painel);
    caixa = document.createElement("div"); caixa.className = "vento-lado"; mapa.appendChild(caixa);
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = arq("vento.css"); document.head.appendChild(l);
    var s = document.createElement("script"); s.src = arq("vento.js");
    var dados = fetch(arq("vento_bh.json")).then(function (r) { if (!r.ok) throw new Error(); return r.json(); });
    var js = new Promise(function (ok, erro) { s.onload = ok; s.onerror = erro; document.head.appendChild(s); });
    Promise.all([dados, js]).then(function (r) {
      painel.textContent = "";
      var q = window.GabaritoBlocos;
      estudo = window.GabaritoVento.montar({ painel: painel, mapa: caixa }, { dados: r[0], lote: q.lote, predios: q.predios });
    }).catch(function () { painel.textContent = "Não consegui carregar o estudo de vento."; painel.remove(); caixa.remove(); carregando = false; });
  }
  document.addEventListener("gab:blocos", ligar);
})();

/* Transparência: um "i" ao lado de cada título das abas novas, dizendo de onde veio e o que não diz. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha");
  if (!ficha) return;
  var CTM = "Contorno e área: Cadastro Técnico Municipal (Prefeitura de BH), cópia de julho/2026.";
  var PREDIOS = "Contornos dos prédios: Overture Maps (OpenStreetMap, Google e Microsoft). Altura: medição da Prefeitura (2015), OpenStreetMap ou estimativa pelo IPTU; sem nenhuma delas, 2 andares. É ilustração do entorno, não levantamento.";
  var ITBI = "Guias de ITBI quitadas, Portal de Dados Abertos da Prefeitura (CC BY), até novembro/2026, agrupadas por bairro pelo Gabarito. É a base de cálculo do imposto, não preço de venda nem avaliação. Com poucas compras, fica sem número.";
  var VENTO = "Medições do aeroporto da Pampulha (SBBH), 2016 a 2025, arquivo da Iowa State University. O desenho do ar é ilustração nossa, não simulação: relevo e canal das ruas não entram.";
  var regras = [
    [".aba-mercado .mkf-topo h2", ITBI],
    [".aba-mercado .mkf section:nth-of-type(-n+3) h3", ITBI + " Apartamento e casa usam a área construída do cadastro."],
    [".aba-mercado .mkf section:nth-of-type(4) h3", "Projetos aprovados (até novembro/2026) e habite-se (até outubro/2026), Dados Abertos da Prefeitura (CC BY), somados por bairro pelo Gabarito. Aprovado não quer dizer construído."],
    [".aba-estudar .sol-painel legend", function (t) {
      if (/Carta/.test(t)) return "Projeção estereográfica calculada pelo Gabarito para a latitude deste lote, em hora solar. A sombra vem dos contornos e alturas aproximados dos vizinhos (ver Prédios ao redor); relevo, árvores e o seu próprio prédio além da fachada escolhida não entram. A fachada é suposta na divisa, sem recuo. Não é laudo de insolação.";
      if (/Prédios/.test(t)) return PREDIOS + " Terreno: curvas de nível da Prefeitura.";
      if (/Altura/.test(t)) return "O volume é conta do Gabarito sobre os afastamentos da Lei 11.181/19 (Anexo XII) e os tetos conhecidos deste lote. Não é projeto nem aprovação: confira na aba A lei.";
      if (/Horas/.test(t)) return "Conta do Gabarito: posição do sol calculada para a data, sombras dos prédios e do terreno. Árvores, telhados, muros e obras depois de 2015 não entram.";
      if (/Baixar/.test(t)) return "As imagens saem deste mesmo modelo, com as mesmas limitações. Não substituem estudo de insolação assinado.";
      return "Posição do sol calculada para Belo Horizonte na data e hora escolhidas.";
    }],
    [".aba-estudar .vt-painel h3, .aba-estudar .vt-painel h4, .aba-estudar .vt-painel legend", VENTO],
    ['[data-painel="dxf"] h3', CTM + " Envelope, projeção e faixa permeável são contas do Gabarito. Construções: foto aérea de 2015 da Prefeitura."],
    ['[data-painel="entorno"] h3', PREDIOS + " Terreno: curvas de nível da Prefeitura. Ruas: OpenStreetMap."],
    ['[data-painel="sol"] h3', "Imagens do estudo de sol: modelo do Gabarito com prédios e terreno (ver o estudo). Não substituem estudo assinado."]
  ];
  var n = 0;
  function por(titulo, texto) {
    if (titulo.querySelector(".porque")) return;
    var b = document.createElement("button"), caixa = document.createElement("div");
    b.type = "button"; b.className = "porque"; b.textContent = "i";
    b.setAttribute("aria-label", "De onde vem: " + titulo.textContent.trim()); b.setAttribute("aria-expanded", "false");
    caixa.className = "porque-caixa"; caixa.id = "porque-" + (++n); b.setAttribute("aria-controls", caixa.id);
    caixa.innerHTML = "<div><p></p></div>"; caixa.querySelector("p").textContent = texto;
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); b.setAttribute("aria-expanded", caixa.classList.toggle("aberta")); });
    titulo.appendChild(b);
    var depoisDe = titulo.parentNode.matches(".fsec-cab") ? titulo.parentNode : titulo;
    depoisDe.parentNode.insertBefore(caixa, depoisDe.nextSibling);
  }
  function decorar() {
    regras.forEach(function (r) {
      ficha.querySelectorAll(r[0]).forEach(function (t) { por(t, typeof r[1] === "function" ? r[1](t.textContent) : r[1]); });
    });
  }
  var marcado = 0;
  new MutationObserver(function () { if (!marcado) marcado = requestAnimationFrame(function () { marcado = 0; decorar(); }); }).observe(ficha, { childList: true, subtree: true });
  decorar();
})();
