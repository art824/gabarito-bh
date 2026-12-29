/* O palco das abas Estudar e Levar. O mapa do topo da ficha continua vivo: a caixa cresce, a câmera dele anda e o estudo (sol.js,
   uma camada dentro do MapLibre) acrescenta sombras, volume, recorte e planta conforme a aba e o item escolhido. Fala com a aba
   Levar por eventos "gab:levar". Na aba "A lei" tudo volta ao que era. Se qualquer coisa falhar, a ficha continua funcionando. */
(function () {
  "use strict";
  var ficha = document.querySelector(".ficha"), mapa = document.getElementById("mapa-lote");
  if (!ficha || !mapa || !ficha.querySelector(".abas")) return;
  var topo = mapa.parentElement, nav = document.querySelector("nav");
  /* lote grande ou mapa sem 3D: o mapa avisa que vai ficar plano, e a passagem não espera por prédios que não vêm */
  var plano = false;
  document.addEventListener("gabarito-3d-fora", function () { plano = true; });
  var palco, caixaPrevia, aviso, h = null, montando = false, aba = "lei", levar = { item: "dxf", opcoes: {} };
  var html = document.documentElement, vez = 0, relogios = [], cenas = {}, esperando = null, medidaEntrada = "", pose = null, quieto = 0;

  function el(classe, pai) { var d = document.createElement("div"); d.className = classe; if (pai) pai.appendChild(d); return d; }
  function criar() {
    if (palco) return;
    palco = el("palco", mapa);
    caixaPrevia = el("palco-previa fora", palco);
    aviso = el("palco-aviso fora", mapa);             // fora do palco: avisa por cima do mapa enquanto o 3D é montado
    aviso.setAttribute("role", "status");
  }
  function dizer(texto, comPlanta) {
    aviso.textContent = texto || "";
    aviso.classList.toggle("fora", !texto);
    if (comPlanta && document.getElementById("anexo-interativo")) {
      var a = document.createElement("a"); a.href = "#anexo-interativo"; a.textContent = "Ver a planta do lote";
      a.addEventListener("click", function (e) { e.preventDefault(); var b = ficha.querySelector('.abas [data-aba="lei"]'); if (b) b.click();
        setTimeout(function () { var p = document.getElementById("anexo-interativo"); if (p) p.scrollIntoView({ behavior: "smooth" }); }, 700); });
      aviso.appendChild(a);
    }
  }

  /* a aba Mercado usa o mesmo palco sem o estudo de sol: aqui só se abre o espaço e se avisa; quem pinta e move é mercado.js */
  /* junto com o voo da caixa entre a ficha de baixo e a do lado (v2.js), a câmera chega com ela */
  function tempo(ms) { return window.gabTrocando ? Math.min(ms, window.gabVooMs || 820) : ms; }
  function mercado(tipo, alto) { if (tipo === "entrar" && h) h.largar(); var d = { tipo: tipo, alto: alto, palco: palco, pose: pose }; document.dispatchEvent(new CustomEvent("gab:mercado", { detail: d })); return d; }

  /* altura do palco: a tela menos a barra do topo e as abas, que ficam à vista logo abaixo */
  var altoLei = mapa.offsetHeight;   // o Mercado usa o mapa do tamanho do da lei, com a ficha logo abaixo
  function medir() {
    /* a altura da lei de verdade: mapa.js estica o bloco até a barra do topo (altura em linha) depois que este arquivo já rodou */
    if (aba === "mercado") { var al = parseFloat(mapa.style.height); if (al) altoLei = al; mapa.style.setProperty("--palco-h", altoLei + "px"); return altoLei; }
    var n = nav ? nav.offsetHeight : 62, b = ficha.querySelector(".abas").offsetHeight || 64;
    /* o pé do bloco continua por baixo da ficha, como no mapa: a parte à vista é "alto" */
    var pe = parseFloat(mapa.style.getPropertyValue("--faixa-b")) || 0;
    var alto = Math.max(340, window.innerHeight - n - Math.max(b + 4, pe));   // Estudar: só as abas ficam abaixo; o pé do mapa não sobra
    /* o palco fica com o que o painel da aba (controles do estudo ou seletor de Levar) não usa; somando as peças, porque a altura
       da ficha ainda pode estar deslizando */
    var lv = aba !== "lei" && ficha.querySelector(":scope > .aba-" + aba);
    if (lv) alto = Math.max(170, window.innerHeight - n - 1 - Math.max(b + 4 + lv.offsetHeight, pe));
    if (document.documentElement.classList.contains("lado")) { alto = window.innerHeight - n; pe = 0; }
    /* o Mercado é uma ficha que rola: o mapa tem altura própria, não o que sobra da tela */
    if (aba === "mercado") alto = Math.max(300, Math.min(520, window.innerHeight * 0.55)) + pe;
    mapa.style.setProperty("--palco-h", (alto + pe) + "px");
    return alto + pe;
  }

  /* ---------- o envelope da lei nas coordenadas da cena ----------
     /consulta/estudo devolve o lote girado, com a rua para baixo, sem coordenadas. Para pôr o volume no lugar certo, procura o giro e
     o deslocamento que fazem o contorno do desenho cair em cima do lote do mapa (mesmo lote, mesmos cantos). */
  function segmento(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], c = dx * dx + dy * dy, t = c ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / c)) : 0;
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  function longe(pontos, anel) {
    var s = 0;
    pontos.forEach(function (p) {
      var m = Infinity;
      for (var i = 0; i < anel.length; i++) m = Math.min(m, segmento(p, anel[i], anel[(i + 1) % anel.length]));
      s += m;
    });
    return s / pontos.length;
  }
  function aberto(a) { var n = a.length; return n > 1 && Math.hypot(a[0][0] - a[n - 1][0], a[0][1] - a[n - 1][1]) < 1e-6 ? a.slice(0, -1) : a.slice(); }
  function encaixar(contorno, lote) {
    var C = aberto(contorno), U = aberto(lote), melhor = null;
    for (var i = 0; i < C.length; i++) {
      var a = C[i], b = C[(i + 1) % C.length], lc = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (lc < 1) continue;
      for (var j = 0; j < U.length; j++) {
        [[U[j], U[(j + 1) % U.length]], [U[(j + 1) % U.length], U[j]]].forEach(function (par) {
          var p = par[0], q = par[1], a0 = a;       // a função f é guardada: precisa do canto desta volta, não do último
          if (Math.abs(Math.hypot(q[0] - p[0], q[1] - p[1]) - lc) > 0.6) return;
          var t = Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]), co = Math.cos(t), se = Math.sin(t);
          var f = function (v) { var x = v[0] - a0[0], y = v[1] - a0[1]; return [p[0] + x * co - y * se, p[1] + x * se + y * co]; };
          var T = C.map(f), erro = (longe(T, U) + longe(U, T)) / 2;
          if (erro > 0.5) return;
          /* lote retangular encaixa também de cabeça para baixo: desempata o primeiro canto, que é o mesmo nos dois desenhos */
          var nota = erro + 0.01 * Math.hypot(T[0][0] - U[0][0], T[0][1] - U[0][1]);
          if (!melhor || nota < melhor.nota) melhor = { nota: nota, f: f };
        });
      }
    }
    return melhor && melhor.f;
  }
  function anelDoLote() {
    var c = window.GabaritoCena, g = c.lote.geometry, o = c.utm(c.centro[0], c.centro[1]);
    o = [Math.round(o[0]), Math.round(o[1])];       // a mesma origem da cena (mapa-exportar.js, montar)
    var aneis = g.type === "Polygon" ? [g.coordinates[0]] : g.coordinates.map(function (p) { return p[0]; });
    aneis.sort(function (a, b) { return b.length - a.length; });
    return aneis[0].map(function (p) { var u = c.utm(p[0], p[1]); return [u[0] - o[0], u[1] - o[1]]; });
  }
  /* as construções de 2015 não mudam com a altura: vêm na própria página, no mesmo referencial do desenho */
  function existentes(por) {
    try {
      var j = JSON.parse(document.getElementById("dados-estudo").textContent).desenho_inicial;
      return (j.existente || []).map(function (e) { return por(e.contorno); }).filter(Boolean);
    } catch (e) { return []; }
  }
  var tetoConhecido = null, giro = null, memo = {};
  /* teto do lote em metros (CINDACTA, patrimônio ou ADE: o menor), o mesmo que a planta usa; os recuos sozinhos podem deixar mais */
  function tetoDoLote() {
    try {
      var j = JSON.parse(document.getElementById("dados-estudo").textContent);
      return j.cindacta_max_m > 0 ? { m: +j.cindacta_max_m, nome: j.teto_nome || "CINDACTA" } : null;
    } catch (e) { return null; }
  }
  function envelope(altura) {
    var teto = tetoDoLote();
    var chave = Math.round((teto ? Math.min(altura, teto.m) : altura) * 10) / 10;
    if (memo[chave]) return Promise.resolve(memo[chave]);
    var corpo = { lat: +mapa.getAttribute("data-lat"), lon: +mapa.getAttribute("data-lon"), altura: chave, altura_maxima: tetoConhecido };
    var corte = window.AbortController ? new AbortController() : null;   /* 60 s: depois vira "Tentar de novo" */
    var prazo = corte && setTimeout(function () { corte.abort(); }, 60000);
    return fetch("/consulta/estudo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: corte ? corte.signal : undefined })
      .finally(function () { clearTimeout(prazo); })
      .then(function (r) { if (!r.ok) throw new Error("estudo " + r.status); return r.json(); })
      .then(function (d) {
        if (d.sem_afastamentos) throw new Error(d.sem_afastamentos);
        giro = giro || encaixar(d.contorno, anelDoLote());
        if (!giro) throw new Error("Não verificado: não consegui posicionar o envelope sobre o lote.");
        tetoConhecido = d.altura_maxima;
        levarAltura(d.altura_usada);
        var por = function (a) { return a && a.length ? aberto(a).map(giro) : null; };
        var limita = teto && !(d.altura_maxima <= teto.m);
        return (memo[chave] = { anel: por(d.envelope), mancha: por(d.mancha), altura: d.altura_usada, altura_maxima: limita ? teto.m : d.altura_maxima, limite: limita ? teto.nome : null,
          permeavel: por(d.faixa_tp), existente: existentes(por), lateral_m: d.lateral_m, area: d.envelope_area, area_mancha: d.mancha_area, inconstruivel: !!d.inconstruivel });
      });
  }

  /* o que se estuda é o que se leva: o DXF sai calculado para a altura escolhida no desenho */
  function levarAltura(m) {
    if (typeof m !== "number" || !isFinite(m)) return;
    ["baixar-dxf", "baixar-dxf-mapa"].forEach(function (id) {
      var a = document.getElementById(id), href = a && a.getAttribute("href");
      if (!href) return;
      a.setAttribute("href", /[?&]altura=[0-9.]+/.test(href) ? href.replace(/([?&]altura=)[0-9.]+/, "$1" + m) : href + "&altura=" + m);
    });
  }

  /* ---------- o desenho ---------- */
  function carregarSol() {
    if (window.GabaritoSol && window.GabaritoSol.montar) return Promise.resolve();
    var src = (document.querySelector("[data-sol-js]") || { getAttribute: function () { return "/static/sol.js"; } }).getAttribute("data-sol-js");
    return carregarSol.p || (carregarSol.p = new Promise(function (ok, erro) {
      var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { s.remove(); carregarSol.p = null; erro(new Error("sol.js")); };
      document.head.appendChild(s);
    }));
  }
  /* a cena (prédios, terreno, ruas) é pedida uma vez só: quem passa o dedo na aba já adianta o trabalho */
  function comPrazo(p, ms) {   /* a cena que não chega vira erro (e "Tentar de novo"), não "Calculando" para sempre */
    return new Promise(function (ok, erro) {
      var t = setTimeout(function () { erro(new Error("prazo da cena")); }, ms);
      p.then(function (r) { clearTimeout(t); ok(r); }, function (e) { clearTimeout(t); erro(e); });
    });
  }
  function cena(raio, forma) {
    var k = raio + "|" + (forma || "circulo");
    /* ler os pedaços e entregar ao processo paralelo ainda custa um pouco: só depois de a câmera parar */
    var quando = new Promise(function (ok) { setTimeout(ok, Math.max(0, quieto - Date.now())); });
    return cenas[k] || (cenas[k] = quando.then(function () { return comPrazo(window.GabaritoCena.cena(raio, forma, null, true), 60000); }).catch(function (e) { delete cenas[k]; throw e; }));
  }
  window.gabCarregarSol = carregarSol;   // v2.js (aba Estudos) usa este mesmo carregamento
  function adiantar(soSol) {
    if (!window.GabaritoCena || h) return;
    carregarSol().catch(function () {});
    if (!soSol) cena(300, "circulo").catch(function () {});   // a cena do palco serve à aba Baixar; Estudos monta a dela (v2.js)
  }
  /* Estudos abre na Viabilidade (28/12): o sol.js é adiantado quando o mouse chega no botão Sol (v2.js), não na aba */
  [].forEach.call(ficha.querySelectorAll('.abas [data-aba="levar"]'), function (b) {
    var soSol = b.getAttribute("data-aba") === "estudar";
    ["pointerenter", "pointerdown", "focus"].forEach(function (ev) { b.addEventListener(ev, function () { adiantar(soSol); }); });
  });
  /* lote sem zoneamento não traz o painel na página: nasce aqui, para os controles de sol continuarem abaixo do mapa */
  function painelNovo() {
    var a = el("aba-painel aba-estudar", ficha);
    return el("estudo-painel", a);
  }
  /* cria o estudo (uma vez): leve e rápido; a cena pesada vem depois, sozinha, e as sombras entram por fade */
  function montar() {
    if (esperando) return esperando;
    esperando = carregarSol().then(function () {
      var c = window.GabaritoCena, ctx = { envelope: envelope };
      Object.keys(c).forEach(function (k) { ctx[k] = c[k]; });
      ctx.cena = cena;
      /* a aba Estudos tem painel próprio (v2.js): os controles antigos deste desenho ficam fora da página, para não apagá-lo */
      ctx.painel = document.createElement("div"); document.createElement("div").appendChild(ctx.painel);
      h = window.GabaritoSol.montar(mapa, ctx);
      modo();
      h.pronto.catch(function () {});
    }).catch(function (e) { esperando = null; h = null; dizer("Não consegui montar o estudo agora. Toque na aba de novo para tentar.", true); throw e; });
    return esperando;
  }
  function previaAtual() {
    return aba === "levar" && levar.item === "pdf" && window.GabaritoLevar ? window.GabaritoLevar.previa(levar.item) : null;
  }
  function modo() {
    if (!h || aba === "lei" || aba === "mercado") return;
    var o = levar.opcoes || {};
    h.ceu(aba === "estudar");        // o modelo do sol é do estudo; a prévia do que se leva sai sem ele, como o PNG
    if (aba === "estudar" || levar.item === "sol") return h.modo("estudar");
    if (levar.item === "entorno") {
      h.modo("entorno");
      if (o.camadas) h.camadas(o.camadas);
      if (o.raio) h.raio(o.raio);
      if (o.forma) h.forma(o.forma);
    } else if (levar.item === "dxf") { h.modo("planta"); if (o.camadas) h.camadas(o.camadas); }
    else h.modo("link");
  }
  function aplicar() {
    if (!palco || aba === "lei") return;
    if (aba === "mercado") { caixaPrevia.classList.add("fora"); dizer(""); return mercado("entrar", medir()); }
    var previa = previaAtual();
    if (previa) { caixaPrevia.textContent = ""; caixaPrevia.appendChild(previa); dizer(""); }
    caixaPrevia.classList.toggle("fora", !previa);
    if (h) { h.retomar(); modo(); }
  }
  document.addEventListener("gab:levar", function (e) {
    levar = e.detail || levar;
    if (aba === "levar" && mapa.classList.contains("com-palco")) { aplicar(); if (!h) comEstudo(); }
  });
  /* garante o estudo e põe a câmera no lugar dele */
  function comEstudo(ms, desde) {
    var v = vez;
    if (!window.GabaritoCena) {       // o Mercado abre sem o 3D: quem vem dele para Estudar ainda pode ter de esperar
      if (previaAtual()) return;
      desde = desde || Date.now();
      if (Date.now() - desde > 20000) return dizer("O 3D deste lote não carregou. A planta em escala continua na aba A lei.", true);
      dizer("Montando o lote em 3D…");
      return depois(200, function () { if (aba !== "lei" && aba !== "mercado") comEstudo(ms, desde); });
    }
    dizer("");
    montar().then(function () {
      if (v !== vez || aba === "lei") return;
      modo();
      h.entrar(medir(), tempo(ms || 1200));
    }).catch(function () {});
  }

  /* ---------- a passagem ---------- */
  function depois(ms, f) { var v = vez; relogios.push(setTimeout(function () { if (v === vez) f(); }, document.hidden ? 0 : ms)); }
  function novaVez() { vez++; relogios.forEach(clearTimeout); relogios = []; }
  function mapaGL() { return (window.GabaritoCena && window.GabaritoCena.map) || (window.GabaritoMapa || null); }
  function irAoTopo() {
    var y = mapa.getBoundingClientRect().top + window.pageYOffset - (nav ? nav.offsetHeight : 0);
    if (window.pageYOffset > Math.max(0, y)) window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
  }
  function crescer() {
    mapa.classList.add("palco-anima");
    void mapa.offsetHeight;
    mapa.classList.add("com-palco");
  }
  function assentou() { mapa.classList.remove("palco-anima"); }

  function entrar(desde) {
    criar();
    novaVez();
    var previa = previaAtual();
    /* link direto em #estudar ou chegada da página inicial: o mapa termina de se montar na "A lei" (com um aviso) e a passagem é
       a de sempre. Nada cresce vazio. */
    var chegando = html.classList.contains("chegando") || html.classList.contains("chegada-sobe");
    var mk = aba === "mercado";                        // o mercado só precisa do mapa, não do 3D
    var semMapa = mk ? !mapaGL() : !window.GabaritoCena || !(plano || mapa.classList.contains("mapa-3d") || (window.GabaritoCena.map.getZoom() < 14.5 && !chegando));
    var rede = navigator.connection, nunca = !window.GabaritoCena && ((rede && rede.saveData) || (navigator.deviceMemory && navigator.deviceMemory <= 1));
    desde = desde || Date.now();
    if (chegando || (!previa && !nunca && semMapa && Date.now() - desde < (mapaGL() ? 8000 : 20000))) {
      if (!chegando) dizer(mk ? "Abrindo o mapa…" : "Montando o lote em 3D…");
      return depois(100, function () { if (aba !== "lei") entrar(desde); });
    }
    mk = aba === "mercado";
    if (!previa && !mk && !window.GabaritoCena) {       // sem 3D o painel não pode ficar em "Preparando…" para sempre
      var espera = ficha.querySelector(":scope > .aba-estudar .estudo-espera");
      if (espera) espera.textContent = "O estudo de sol precisa do mapa em 3D, que não carregou neste aparelho.";
    }
    if (!previa && !(mk ? mapaGL() : window.GabaritoCena)) return dizer(mk ? "O mapa não carregou. Os números do bairro estão logo abaixo." : "O 3D deste lote não carregou. A planta em escala continua na aba A lei.", true);
    if (!mk && !previa && !h) {                              // o estudo nasce antes de qualquer coisa se mexer (o código dele é pequeno)
      var esta = vez;
      quieto = Date.now() + 1600;                     // a montagem pesada da cena só depois de a câmera parar
      return void montar().then(function () { if (esta === vez && aba !== "lei") entrar(desde); }).catch(function () {});
    }
    dizer("");
    var alto = medir(), m = mapaGL();
    if (m && !pose && window.gabPoseLei) pose = JSON.parse(JSON.stringify(window.gabPoseLei));   // veio de Estudos: a câmera já saiu da pose da lei (v2.js)
    if (m && !pose) {                                  // de onde a câmera sai, para voltar ao mesmo lugar
      var c = m.getCenter(), p = m.getPadding();
      pose = { center: [c.lng, c.lat], zoom: m.getZoom(), bearing: m.getBearing(), pitch: Math.max(m.getPitch(), mapa.classList.contains("mapa-3d") ? (window.innerWidth <= 780 ? 50 : 55) : 0),
        padding: { top: p.top, bottom: p.bottom, left: p.left, right: p.right }, minZoom: m.getMinZoom() };
    }
    document.dispatchEvent(new CustomEvent("gab:palco"));
    mapa.classList.remove("palco-volta");
    mapa.classList.add("palco-vai");                   // o giro do mapa para aqui
    topo.classList.toggle("no-palco", !mk);   // no Mercado a busca fica, como na lei
    irAoTopo();
    palco.classList.add("visivel");
    crescer();
    depois(1300, assentou);
    quieto = Date.now() + 1350;
    aplicar();
    if (h && !mk) h.entrar(alto, tempo(1200));
  }

  function sair(noLugar) {           // noLugar: o Mercado já devolveu a câmera (um movimento aqui erraria com a caixa encolhendo)
    if (!palco) return;
    novaVez();
    dizer("");
    quieto = 0;
    var estava = mapa.classList.contains("com-palco");
    topo.classList.remove("no-palco");
    palco.classList.remove("visivel");
    if (estava) { mapa.classList.add("palco-anima"); void mapa.offsetHeight; mapa.classList.remove("com-palco"); }
    if (h) h.sair(noLugar ? null : pose, estava ? tempo(1100) : 0);
    else if (!noLugar && pose && mapaGL()) mapaGL().easeTo({ center: pose.center, zoom: pose.zoom, pitch: pose.pitch, padding: pose.padding, duration: estava ? tempo(1100) : 0, essential: true });
    depois(estava ? 1150 : 0, function () {
      if (h) h.pausar();
      caixaPrevia.classList.add("fora");
      var m = mapaGL();
      if (m && pose) { var mz = pose.minZoom, limite = function () { m.setMinZoom(mz); }; if (m.isMoving()) m.once("moveend", limite); else limite(); }   // no fim do movimento: antes, o limite cortava o zoom in
      pose = null;
      mapa.classList.remove("palco-anima", "palco-vai");
      mapa.classList.add("palco-volta");
      if (medidaEntrada !== window.innerWidth + "x" + window.innerHeight) window.dispatchEvent(new Event("resize"));   // a janela mudou no meio
    });
  }

  function mudou() {
    var nova = ficha.getAttribute("data-aba") || "lei";
    if (nova === "estudar" || nova === "inicio" || nova === "transporte" || nova === "entorno") nova = "lei";   // Estudos tem o desenho próprio (v2.js): o mapa da ficha descansa por baixo
    if (nova === aba) return;
    var antes = aba; aba = nova;
    var noLugar = antes === "mercado" && mercado("sair").pronto;
    if (nova === "lei") return sair(noLugar);
    if (nova === "levar") document.dispatchEvent(new CustomEvent("gab:pede-levar"));
    topo.classList.toggle("no-palco", nova !== "mercado");
    if (antes === "lei") { medidaEntrada = window.innerWidth + "x" + window.innerHeight; return entrar(); }
    if (!mapa.classList.contains("com-palco")) return entrar();   // trocou antes de a passagem começar
    novaVez();
    quieto = Date.now() + 1000;
    mapa.classList.add("palco-anima");
    if (h && nova === "mercado") { h.ceu(false); h.sair(null, 500); depois(600, function () { h.pausar(); }); }   // o estudo sai, a câmera fica para o mercado
    var alto = medir();
    if (h && nova !== "mercado" && antes !== "mercado") h.redimensionar(alto, 900);
    aplicar();
    if (h && nova !== "mercado" && antes === "mercado") h.entrar(alto, tempo(1200));
    if (!h && nova !== "mercado" && !previaAtual()) comEstudo(900);
    depois(950, assentou);
  }
  /* em Levar cada item tem uma altura: o palco cede ou ganha a diferença, para a tela continuar sem rolagem */
  var ajuste;
  if (window.ResizeObserver) [].forEach.call(ficha.querySelectorAll(":scope > .aba-levar, :scope > .aba-estudar"), function (p) { new ResizeObserver(function () {
    /* ao lado, a altura do painel não muda o mapa: abrir um item de Baixar ou voltar para a lista não reenquadra a câmera */
    if (p.classList.contains("aba-levar") && document.documentElement.classList.contains("lado")) return;
    clearTimeout(ajuste);
    ajuste = setTimeout(function () {
      if (aba === "lei" || aba === "mercado" || !palco || !mapa.classList.contains("com-palco")) return;
      if (mapa.classList.contains("palco-anima")) return depois(300, function () { var a = medir(); if (h) h.redimensionar(a, 300); });
      var a = medir(); if (h) h.redimensionar(a, 300);
    }, 340);
  }).observe(p); });
  /* "Quer baixar este estudo?": Levar já abre no item das sombras; a troca é a mesma das abas */
  ficha.querySelectorAll("[data-baixar-estudo]").forEach(function (b) {
    b.addEventListener("click", function () {
      try { if (window.gtag) window.gtag("event", "estudo_baixar_pedido"); } catch (e) {}
      var item = document.getElementById("lv-sol"), aba_ = ficha.querySelector('.abas [data-aba="levar"]');
      if (item) item.click();
      if (aba_) { aba_.click(); aba_.focus({ preventScroll: true }); }
    });
  });
  /* primeira mexida nos controles do sol (datas, hora, animação): conta uma vez por página */
  var solUsado = false, abaSol = ficha.querySelector(":scope > .aba-estudar");
  if (abaSol) ["click", "input"].forEach(function (t) {
    abaSol.addEventListener(t, function (e) {
      if (solUsado || !e.isTrusted || !e.target.closest("button, input, select") || e.target.closest("[data-baixar-estudo], [data-abre-sol], .viab-painel, .estudo-tipos")) return;   // a viabilidade e o seletor de estudo não são uso do sol
      solUsado = true; try { if (window.gtag) window.gtag("event", "estudo_sol_usado"); } catch (x) {}
    }, true);
  });
  new MutationObserver(function () { mudou(); }).observe(ficha, { attributes: true, attributeFilter: ["data-aba"] });
  /* depois do mapa.js (que remede a altura no mesmo evento) e uma vez só ao arrastar a janela */
  var relogioRedim = 0;
  function cabe() { return aba !== "lei" && palco && mapa.classList.contains("com-palco") && !mapa.classList.contains("palco-anima"); }
  window.addEventListener("resize", function () {
    if (window.gabTrocando) return;   // no meio da troca de vista (v2.js) a aba ainda é a antiga: medir aqui moveria a câmera à toa
    if (!cabe()) return;
    clearTimeout(relogioRedim);
    relogioRedim = setTimeout(function () { if (window.gabTrocando || !cabe()) return; var a = medir(); if (aba === "mercado") mercado("redimensionar", a); else if (h) h.redimensionar(a); }, 150);
  });
  window.GabaritoEnvelope = envelope;
  mudou();           // a página pode já ter aberto em #estudar ou #levar
})();
